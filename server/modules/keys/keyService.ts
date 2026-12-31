import type { AppConfig } from '../../config.ts';
import type { KyaDatabase } from '../../db/database.ts';
import {
  decryptPrivatePem,
  encryptPrivatePem,
  generateEd25519KeyPair,
} from '../../core/crypto.ts';
import { logger } from '../../core/logger.ts';

export class KeyService {
  private readonly db: KyaDatabase;
  private readonly config: AppConfig;

  constructor(db: KyaDatabase, config: AppConfig) {
    this.db = db;
    this.config = config;
    this.ensureActiveSigningKey();
  }

  private ensureActiveSigningKey(): void {
    const existing = this.db.conn
      .prepare("SELECT kid FROM signing_keys WHERE status = 'active' ORDER BY created_at DESC LIMIT 1")
      .get() as { kid: string } | undefined;

    if (existing) {
      return;
    }

    if (this.config.isProduction && !this.config.keyEncryptionSecret) {
      logger.warn('signing_key_encryption_unset', {
        message:
          'KYA_KEY_ENCRYPTION_SECRET is not set in production. Set a strong secret to wrap Ed25519 private keys with AES-256-GCM.',
      });
    }

    const pair = generateEd25519KeyPair();
    const isEncrypted = Boolean(this.config.keyEncryptionSecret);
    const privateKeyMaterial = this.config.keyEncryptionSecret
      ? encryptPrivatePem(pair.privateKeyPem, this.config.keyEncryptionSecret)
      : pair.privateKeyPem;

    this.db.conn
      .prepare(
        `INSERT INTO signing_keys (
           kid, algorithm, public_key_pem, public_jwk_json,
           private_key_material, is_encrypted, status, created_at
         ) VALUES (?, 'EdDSA', ?, ?, ?, ?, 'active', ?)`,
      )
      .run(
        pair.kid,
        pair.publicKeyPem,
        JSON.stringify(pair.publicJwk),
        privateKeyMaterial,
        isEncrypted ? 1 : 0,
        new Date().toISOString(),
      );

    logger.info('ed25519_signing_key_initialized', {
      kid: pair.kid,
      encryptedAtRest: isEncrypted,
    });
  }

  getActiveSigningKey(): { kid: string; privateKeyPem: string; publicKeyPem: string } {
    this.ensureActiveSigningKey();
    const row = this.db.conn
      .prepare(
        `SELECT kid, public_key_pem, private_key_material, is_encrypted
         FROM signing_keys
         WHERE status = 'active'
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .get() as {
      kid: string;
      public_key_pem: string;
      private_key_material: string;
      is_encrypted: number;
    };

    const privateKeyPem = row.is_encrypted
      ? (() => {
          if (!this.config.keyEncryptionSecret) {
            throw new Error(
              'Signing key is encrypted at rest, but KYA_KEY_ENCRYPTION_SECRET is missing.',
            );
          }
          return decryptPrivatePem(row.private_key_material, this.config.keyEncryptionSecret);
        })()
      : row.private_key_material;

    return {
      kid: row.kid,
      privateKeyPem,
      publicKeyPem: row.public_key_pem,
    };
  }

  getPublicKeyPemByKid(kid: string): string | null {
    const row = this.db.conn
      .prepare('SELECT public_key_pem FROM signing_keys WHERE kid = ?')
      .get(kid) as { public_key_pem: string } | undefined;
    return row ? row.public_key_pem : null;
  }

  rotateSigningKey(): { newKid: string } {
    const pair = generateEd25519KeyPair();
    const isEncrypted = Boolean(this.config.keyEncryptionSecret);
    const privateKeyMaterial = this.config.keyEncryptionSecret
      ? encryptPrivatePem(pair.privateKeyPem, this.config.keyEncryptionSecret)
      : pair.privateKeyPem;

    this.db.transaction(() => {
      this.db.conn
        .prepare("UPDATE signing_keys SET status = 'retired' WHERE status = 'active'")
        .run();
      this.db.conn
        .prepare(
          `INSERT INTO signing_keys (
             kid, algorithm, public_key_pem, public_jwk_json,
             private_key_material, is_encrypted, status, created_at
           ) VALUES (?, 'EdDSA', ?, ?, ?, ?, 'active', ?)`,
        )
        .run(
          pair.kid,
          pair.publicKeyPem,
          JSON.stringify(pair.publicJwk),
          privateKeyMaterial,
          isEncrypted ? 1 : 0,
          new Date().toISOString(),
        );
    });
    return { newKid: pair.kid };
  }

  getJwks(): { keys: Array<Record<string, unknown>> } {
    const rows = this.db.conn
      .prepare('SELECT public_jwk_json, status FROM signing_keys ORDER BY created_at DESC')
      .all() as Array<{ public_jwk_json: string; status: string }>;

    return {
      keys: rows.map((r) => ({
        ...(JSON.parse(r.public_jwk_json) as Record<string, unknown>),
        key_status: r.status,
      })),
    };
  }
}
