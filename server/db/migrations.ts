import type { DatabaseSync } from 'node:sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_kya_relational_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        domain TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        domain_verified INTEGER NOT NULL DEFAULT 0 CHECK (domain_verified IN (0,1)),
        plan TEXT NOT NULL DEFAULT 'enterprise' CHECK (plan IN ('free','developer','business','enterprise')),
        auto_approve_max_risk INTEGER NOT NULL DEFAULT 24 CHECK (auto_approve_max_risk BETWEEN 0 AND 100),
        manual_review_threshold INTEGER NOT NULL DEFAULT 50 CHECK (manual_review_threshold BETWEEN 0 AND 100),
        require_domain_verification_for_prod INTEGER NOT NULL DEFAULT 1 CHECK (require_domain_verification_for_prod IN (0,1)),
        default_credential_ttl_days INTEGER NOT NULL DEFAULT 180 CHECK (default_credential_ttl_days BETWEEN 7 AND 730),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        email_verified INTEGER NOT NULL DEFAULT 0 CHECK (email_verified IN (0,1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS organization_members (
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('owner','admin','security_officer','developer','integrator','viewer')),
        created_at TEXT NOT NULL,
        PRIMARY KEY (organization_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS signing_keys (
        kid TEXT PRIMARY KEY,
        algorithm TEXT NOT NULL DEFAULT 'EdDSA',
        public_key_pem TEXT NOT NULL,
        public_jwk_json TEXT NOT NULL,
        private_key_material TEXT NOT NULL,
        is_encrypted INTEGER NOT NULL DEFAULT 0 CHECK (is_encrypted IN (0,1)),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','retired')),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        kya_id TEXT NOT NULL UNIQUE,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        developer_name TEXT NOT NULL,
        developer_email TEXT NOT NULL,
        domain TEXT NOT NULL DEFAULT '',
        domain_verified INTEGER NOT NULL DEFAULT 0 CHECK (domain_verified IN (0,1)),
        ownership_method TEXT NOT NULL DEFAULT 'email' CHECK (ownership_method IN ('email','dns','document','admin_approval','third_party')),
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        framework TEXT NOT NULL,
        model_provider TEXT NOT NULL,
        model_identifier TEXT NOT NULL,
        environment TEXT NOT NULL CHECK (environment IN ('development','staging','production')),
        version TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('draft','pending_verification','under_review','verified','verified_with_restrictions','rejected','suspended','expired','revoked')),
        identity_verified INTEGER NOT NULL DEFAULT 0 CHECK (identity_verified IN (0,1)),
        configuration_assessed INTEGER NOT NULL DEFAULT 0 CHECK (configuration_assessed IN (0,1)),
        behavior_monitored INTEGER NOT NULL DEFAULT 0 CHECK (behavior_monitored IN (0,1)),
        data_classification TEXT NOT NULL CHECK (data_classification IN ('public','internal','confidential','regulated')),
        risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
        risk_classification TEXT NOT NULL DEFAULT 'low' CHECK (risk_classification IN ('low','moderate','high','critical')),
        controls_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_agents_org ON agents(organization_id);
      CREATE INDEX IF NOT EXISTS idx_agents_org_status ON agents(organization_id, status);
      CREATE INDEX IF NOT EXISTS idx_agents_org_risk ON agents(organization_id, risk_classification);

      CREATE TABLE IF NOT EXISTS agent_capabilities (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        tools_json TEXT NOT NULL DEFAULT '[]',
        required_permissions_json TEXT NOT NULL DEFAULT '[]',
        data_access TEXT NOT NULL CHECK (data_access IN ('public','internal','confidential','regulated')),
        declared_risk TEXT NOT NULL CHECK (declared_risk IN ('low','moderate','high','critical')),
        evidence_ref TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_capabilities_agent ON agent_capabilities(agent_id);

      CREATE TABLE IF NOT EXISTS agent_permissions (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        resource TEXT NOT NULL,
        category TEXT NOT NULL,
        scope TEXT NOT NULL,
        excessive INTEGER NOT NULL DEFAULT 0 CHECK (excessive IN (0,1)),
        least_privilege_recommendation TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_permissions_agent ON agent_permissions(agent_id);

      CREATE TABLE IF NOT EXISTS agent_versions (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        version TEXT NOT NULL,
        config_hash TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_agent_versions_agent ON agent_versions(agent_id);

      CREATE TABLE IF NOT EXISTS ownership_challenges (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        domain TEXT NOT NULL,
        method TEXT NOT NULL CHECK (method IN ('dns','document','admin_approval','third_party')),
        txt_host TEXT NOT NULL,
        txt_token TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending','verified','failed')),
        last_checked_at TEXT,
        last_error TEXT,
        verified_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        verified_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ownership_agent ON ownership_challenges(agent_id);

      CREATE TABLE IF NOT EXISTS evidence_objects (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        storage_filename TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        sha256_hash TEXT NOT NULL,
        uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_evidence_agent ON evidence_objects(agent_id);

      CREATE TABLE IF NOT EXISTS risk_assessments (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        agent_version TEXT NOT NULL,
        policy_version TEXT NOT NULL,
        scoring_config_hash TEXT NOT NULL,
        inputs_json TEXT NOT NULL,
        total_score INTEGER NOT NULL CHECK (total_score BETWEEN 0 AND 100),
        classification TEXT NOT NULL CHECK (classification IN ('low','moderate','high','critical')),
        critical_override INTEGER NOT NULL CHECK (critical_override IN (0,1)),
        requires_manual_review INTEGER NOT NULL CHECK (requires_manual_review IN (0,1)),
        category_scores_json TEXT NOT NULL,
        recommendations_json TEXT NOT NULL,
        decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','verified','verified_with_restrictions','rejected')),
        reviewer_notes TEXT,
        reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        reviewed_by_name TEXT,
        reviewed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_assessments_org ON risk_assessments(organization_id);
      CREATE INDEX IF NOT EXISTS idx_assessments_agent ON risk_assessments(agent_id);

      CREATE TABLE IF NOT EXISTS risk_findings (
        id TEXT PRIMARY KEY,
        assessment_id TEXT NOT NULL REFERENCES risk_assessments(id) ON DELETE CASCADE,
        finding_code TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL CHECK (severity IN ('low','moderate','high','critical')),
        title TEXT NOT NULL,
        evidence_ref TEXT NOT NULL,
        reason TEXT NOT NULL,
        impact TEXT NOT NULL,
        remediation TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'deterministic' CHECK (source IN ('deterministic')),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_findings_assessment ON risk_findings(assessment_id);

      CREATE TABLE IF NOT EXISTS ai_analyses (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        assessment_id TEXT NOT NULL REFERENCES risk_assessments(id) ON DELETE CASCADE,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        model TEXT NOT NULL,
        summary TEXT NOT NULL,
        dangerous_combinations_json TEXT NOT NULL,
        recommendations_json TEXT NOT NULL,
        evidence_gaps_json TEXT NOT NULL,
        advisory_decision TEXT NOT NULL,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ai_analyses_assessment ON ai_analyses(assessment_id);

      CREATE TABLE IF NOT EXISTS credentials (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        kya_agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        agent_version TEXT NOT NULL,
        credential_version INTEGER NOT NULL DEFAULT 1,
        issuer TEXT NOT NULL,
        owner_label TEXT NOT NULL,
        verification_level TEXT NOT NULL CHECK (verification_level IN ('standard','restricted','enhanced')),
        risk_classification TEXT NOT NULL CHECK (risk_classification IN ('low','moderate','high','critical')),
        risk_score INTEGER NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
        risk_policy_version TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active','suspended','expired','revoked')),
        issued_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        revocation_reason TEXT,
        revoked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        issued_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        kid TEXT NOT NULL REFERENCES signing_keys(kid),
        algorithm TEXT NOT NULL DEFAULT 'EdDSA',
        canonical_hash TEXT NOT NULL,
        jws_token TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_credentials_org ON credentials(organization_id);
      CREATE INDEX IF NOT EXISTS idx_credentials_agent ON credentials(agent_id);
      CREATE INDEX IF NOT EXISTS idx_credentials_status ON credentials(status);

      CREATE TABLE IF NOT EXISTS monitoring_events (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        agent_name TEXT NOT NULL,
        event_type TEXT NOT NULL,
        severity TEXT NOT NULL CHECK (severity IN ('low','moderate','high','critical')),
        summary TEXT NOT NULL,
        previous_value TEXT NOT NULL DEFAULT '',
        new_value TEXT NOT NULL DEFAULT '',
        reassessment_id TEXT REFERENCES risk_assessments(id) ON DELETE SET NULL,
        acknowledged INTEGER NOT NULL DEFAULT 0 CHECK (acknowledged IN (0,1)),
        acknowledged_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        acknowledged_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_monitoring_org ON monitoring_events(organization_id);
      CREATE INDEX IF NOT EXISTS idx_monitoring_agent ON monitoring_events(agent_id);

      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        agent_id TEXT,
        actor_id TEXT,
        actor_name TEXT NOT NULL,
        event_type TEXT NOT NULL,
        previous_state TEXT NOT NULL,
        new_state TEXT NOT NULL,
        evidence_ref TEXT,
        correlation_id TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        record_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (organization_id, seq)
      );
      CREATE INDEX IF NOT EXISTS idx_audit_org_seq ON audit_events(organization_id, seq);

      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        prefix TEXT NOT NULL,
        key_hash TEXT NOT NULL UNIQUE,
        scopes_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        last_used_at TEXT,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_api_keys_org ON api_keys(organization_id);

      CREATE TABLE IF NOT EXISTS webhooks (
        id TEXT PRIMARY KEY,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        url TEXT NOT NULL,
        signing_secret TEXT NOT NULL,
        events_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_webhooks_org ON webhooks(organization_id);

      CREATE TABLE IF NOT EXISTS webhook_deliveries (
        id TEXT PRIMARY KEY,
        webhook_id TEXT NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
        organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        status_code INTEGER,
        success INTEGER NOT NULL CHECK (success IN (0,1)),
        error_message TEXT,
        delivered_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_wh ON webhook_deliveries(webhook_id);
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<number>(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (r) => r.version,
    ),
  );

  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(m.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        m.version,
        m.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}
