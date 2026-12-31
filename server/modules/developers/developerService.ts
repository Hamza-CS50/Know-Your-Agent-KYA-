import type { AppConfig } from '../../config.ts';
import type { KyaDatabase } from '../../db/database.ts';
import {
  generateId,
  generateOpaqueSecret,
  hmacSha256Hex,
  sha256Hex,
} from '../../core/crypto.ts';
import { badRequest, notFound } from '../../core/errors.ts';
import { logger } from '../../core/logger.ts';
import { assertSafeWebhookUrl } from '../../core/ssrf.ts';
import type { AuditService } from '../audit/auditService.ts';

export const ALLOWED_API_SCOPES = [
  'agents:read',
  'agents:write',
  'credentials:verify',
  'credentials:read',
  'monitoring:write',
  'audit:read',
] as const;

export const ALLOWED_WEBHOOK_EVENTS = [
  'credential.issued',
  'credential.revoked',
  'monitoring.drift_detected',
  'risk.reassessed',
  'agent.registered',
  'webhook.ping',
] as const;

export class DeveloperService {
  private readonly db: KyaDatabase;
  private readonly config: AppConfig;
  private readonly audit: AuditService;

  constructor(db: KyaDatabase, config: AppConfig, audit: AuditService) {
    this.db = db;
    this.config = config;
    this.audit = audit;
  }

  createApiKey(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    name: string;
    scopes: string[];
    correlationId?: string;
  }) {
    const uniqueScopes = Array.from(new Set(input.scopes));
    if (uniqueScopes.length === 0) {
      throw badRequest('At least one API key scope is required.');
    }
    const invalid = uniqueScopes.filter(
      (s) => !(ALLOWED_API_SCOPES as readonly string[]).includes(s),
    );
    if (invalid.length > 0) {
      throw badRequest(`Unsupported API key scope(s): ${invalid.join(', ')}`);
    }

    const id = generateId('key');
    const rawKey = generateOpaqueSecret('kya_live');
    const prefix = `${rawKey.slice(0, 14)}...${rawKey.slice(-4)}`;
    const keyHash = sha256Hex(rawKey);
    const now = new Date().toISOString();

    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `INSERT INTO api_keys (
             id, organization_id, name, prefix, key_hash, scopes_json,
             status, created_by_user_id, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        )
        .run(
          id,
          input.organizationId,
          input.name.trim(),
          prefix,
          keyHash,
          JSON.stringify(uniqueScopes),
          input.actorId,
          now,
        );

      this.audit.append({
        organizationId: input.organizationId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'api_key.created',
        previousState: 'none',
        newState: `${input.name.trim()} (${uniqueScopes.join(', ')})`,
        evidenceRef: `apikey://${id}`,
        correlationId: input.correlationId,
      });
    });

    return {
      id,
      name: input.name.trim(),
      prefix,
      scopes: uniqueScopes,
      status: 'active' as const,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: now,
      plaintextKey: rawKey, // Returned exactly once at creation time
    };
  }

  listApiKeys(organizationId: string) {
    const rows = this.db.conn
      .prepare(
        `SELECT id, name, prefix, scopes_json, status, last_used_at, revoked_at, created_at
         FROM api_keys
         WHERE organization_id = ?
         ORDER BY created_at DESC`,
      )
      .all(organizationId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      prefix: String(r.prefix),
      scopes: JSON.parse(String(r.scopes_json)) as string[],
      status: String(r.status) as 'active' | 'revoked',
      lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
      revokedAt: r.revoked_at ? String(r.revoked_at) : null,
      createdAt: String(r.created_at),
    }));
  }

  revokeApiKey(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    keyId: string;
    correlationId?: string;
  }) {
    const row = this.db.conn
      .prepare('SELECT id, name, status FROM api_keys WHERE id = ? AND organization_id = ?')
      .get(input.keyId, input.organizationId) as
      | { id: string; name: string; status: string }
      | undefined;

    if (!row) throw notFound('API key not found.');
    if (row.status === 'revoked') return { id: row.id, status: 'revoked' as const };

    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.conn
        .prepare("UPDATE api_keys SET status = 'revoked', revoked_at = ? WHERE id = ?")
        .run(now, row.id);

      this.audit.append({
        organizationId: input.organizationId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'api_key.revoked',
        previousState: 'active',
        newState: `revoked (${row.name})`,
        evidenceRef: `apikey://${row.id}`,
        correlationId: input.correlationId,
      });
    });

    return { id: row.id, status: 'revoked' as const, revokedAt: now };
  }

  async createWebhook(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    name: string;
    url: string;
    events: string[];
    correlationId?: string;
  }) {
    const uniqueEvents = Array.from(new Set(input.events));
    if (uniqueEvents.length === 0) {
      throw badRequest('Subscribe to at least one webhook event.');
    }
    const invalid = uniqueEvents.filter(
      (e) => !(ALLOWED_WEBHOOK_EVENTS as readonly string[]).includes(e),
    );
    if (invalid.length > 0) {
      throw badRequest(`Unsupported webhook event(s): ${invalid.join(', ')}`);
    }

    let validated: URL;
    try {
      validated = await assertSafeWebhookUrl(input.url, {
        allowHttp: this.config.allowInsecureWebhookHttp,
      });
    } catch (err) {
      throw badRequest(err instanceof Error ? err.message : 'Invalid webhook URL.');
    }

    const id = generateId('wh');
    const signingSecret = generateOpaqueSecret('whsec');
    const now = new Date().toISOString();

    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `INSERT INTO webhooks (
             id, organization_id, name, url, signing_secret, events_json,
             active, created_by_user_id, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        )
        .run(
          id,
          input.organizationId,
          input.name.trim(),
          validated.toString(),
          signingSecret,
          JSON.stringify(uniqueEvents),
          input.actorId,
          now,
          now,
        );

      this.audit.append({
        organizationId: input.organizationId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'webhook.created',
        previousState: 'none',
        newState: `${input.name.trim()} -> ${validated.origin}${validated.pathname}`,
        evidenceRef: `webhook://${id}`,
        correlationId: input.correlationId,
      });
    });

    return {
      id,
      name: input.name.trim(),
      url: validated.toString(),
      events: uniqueEvents,
      active: true,
      signingSecret, // Revealed once on creation
      createdAt: now,
    };
  }

  listWebhooks(organizationId: string) {
    const rows = this.db.conn
      .prepare(
        `SELECT id, name, url, events_json, active, created_at, updated_at
         FROM webhooks
         WHERE organization_id = ?
         ORDER BY created_at DESC`,
      )
      .all(organizationId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      url: String(r.url),
      events: JSON.parse(String(r.events_json)) as string[],
      active: Boolean(r.active),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  toggleWebhook(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    webhookId: string;
    active: boolean;
    correlationId?: string;
  }) {
    const row = this.db.conn
      .prepare('SELECT id, name, active FROM webhooks WHERE id = ? AND organization_id = ?')
      .get(input.webhookId, input.organizationId) as
      | { id: string; name: string; active: number }
      | undefined;
    if (!row) throw notFound('Webhook endpoint not found.');

    const now = new Date().toISOString();
    this.db.conn
      .prepare('UPDATE webhooks SET active = ?, updated_at = ? WHERE id = ?')
      .run(input.active ? 1 : 0, now, row.id);

    this.audit.append({
      organizationId: input.organizationId,
      actorId: input.actorId,
      actorName: input.actorName,
      eventType: 'webhook.toggled',
      previousState: row.active ? 'active' : 'paused',
      newState: `${row.name}: ${input.active ? 'active' : 'paused'}`,
      evidenceRef: `webhook://${row.id}`,
      correlationId: input.correlationId,
    });

    return { id: row.id, active: input.active };
  }

  deleteWebhook(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    webhookId: string;
    correlationId?: string;
  }) {
    const row = this.db.conn
      .prepare('SELECT id, name FROM webhooks WHERE id = ? AND organization_id = ?')
      .get(input.webhookId, input.organizationId) as { id: string; name: string } | undefined;
    if (!row) throw notFound('Webhook endpoint not found.');

    this.db.conn.prepare('DELETE FROM webhooks WHERE id = ?').run(row.id);
    this.audit.append({
      organizationId: input.organizationId,
      actorId: input.actorId,
      actorName: input.actorName,
      eventType: 'webhook.deleted',
      previousState: 'active',
      newState: `deleted (${row.name})`,
      evidenceRef: `webhook://${row.id}`,
      correlationId: input.correlationId,
    });
    return { deleted: true, id: row.id };
  }

  listDeliveries(organizationId: string, webhookId?: string) {
    const rows = webhookId
      ? (this.db.conn
          .prepare(
            `SELECT d.*, w.name AS webhook_name
             FROM webhook_deliveries d
             JOIN webhooks w ON w.id = d.webhook_id
             WHERE d.organization_id = ? AND d.webhook_id = ?
             ORDER BY d.delivered_at DESC
             LIMIT 50`,
          )
          .all(organizationId, webhookId) as Array<Record<string, unknown>>)
      : (this.db.conn
          .prepare(
            `SELECT d.*, w.name AS webhook_name
             FROM webhook_deliveries d
             JOIN webhooks w ON w.id = d.webhook_id
             WHERE d.organization_id = ?
             ORDER BY d.delivered_at DESC
             LIMIT 50`,
          )
          .all(organizationId) as Array<Record<string, unknown>>);

    return rows.map((r) => ({
      id: String(r.id),
      webhookId: String(r.webhook_id),
      webhookName: String(r.webhook_name),
      eventType: String(r.event_type),
      statusCode: r.status_code !== null ? Number(r.status_code) : null,
      success: Boolean(r.success),
      errorMessage: r.error_message ? String(r.error_message) : null,
      deliveredAt: String(r.delivered_at),
    }));
  }

  async sendTestPing(input: { organizationId: string; webhookId: string }) {
    const row = this.db.conn
      .prepare(
        `SELECT id, organization_id, url, signing_secret, active
         FROM webhooks
         WHERE id = ? AND organization_id = ?`,
      )
      .get(input.webhookId, input.organizationId) as
      | { id: string; organization_id: string; url: string; signing_secret: string; active: number }
      | undefined;

    if (!row) throw notFound('Webhook endpoint not found.');
    return this.deliverSingle(row, 'webhook.ping', {
      message: 'KYA webhook verification ping',
      webhookId: row.id,
      timestamp: new Date().toISOString(),
    });
  }

  async dispatchEvent(
    organizationId: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const rows = this.db.conn
      .prepare(
        `SELECT id, organization_id, url, signing_secret, events_json
         FROM webhooks
         WHERE organization_id = ? AND active = 1`,
      )
      .all(organizationId) as Array<{
      id: string;
      organization_id: string;
      url: string;
      signing_secret: string;
      events_json: string;
    }>;

    const matching = rows.filter((r) => {
      const events = JSON.parse(r.events_json) as string[];
      return events.includes(eventType);
    });

    await Promise.allSettled(matching.map((wh) => this.deliverSingle(wh, eventType, payload)));
  }

  private async deliverSingle(
    wh: { id: string; organization_id: string; url: string; signing_secret: string },
    eventType: string,
    data: Record<string, unknown>,
  ) {
    const deliveredAt = new Date().toISOString();
    const deliveryId = generateId('dlv');
    const body = JSON.stringify({
      id: deliveryId,
      event: eventType,
      timestamp: deliveredAt,
      data,
    });

    let statusCode: number | null = null;
    let success = false;
    let errorMessage: string | null = null;

    try {
      // Re-validate DNS and private IP restrictions right before every outbound fetch
      const safeUrl = await assertSafeWebhookUrl(wh.url, {
        allowHttp: this.config.allowInsecureWebhookHttp,
      });
      const signature = hmacSha256Hex(wh.signing_secret, `${deliveredAt}.${body}`);
      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-KYA-Event': eventType,
          'X-KYA-Timestamp': deliveredAt,
          'X-KYA-Signature': `v1=${signature}`,
          'X-KYA-Delivery-Id': deliveryId,
        },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(5000),
      });
      statusCode = res.status;
      success = res.status >= 200 && res.status < 300;
      if (!success) {
        errorMessage = `Endpoint responded with HTTP ${res.status}`;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : 'Outbound webhook request failed.';
      logger.warn('webhook_delivery_failed', {
        webhookId: wh.id,
        eventType,
        reason: errorMessage,
      });
    }

    this.db.conn
      .prepare(
        `INSERT INTO webhook_deliveries (
           id, webhook_id, organization_id, event_type, status_code,
           success, error_message, delivered_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        deliveryId,
        wh.id,
        wh.organization_id,
        eventType,
        statusCode,
        success ? 1 : 0,
        errorMessage,
        deliveredAt,
      );

    return { id: deliveryId, webhookId: wh.id, eventType, statusCode, success, errorMessage, deliveredAt };
  }
}
