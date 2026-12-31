import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  dbPath: string;
  uploadDir: string;
  issuerId: string;
  geminiApiKey: string | null;
  keyEncryptionSecret: string | null;
  corsOrigins: string[];
  sessionTtlMs: number;
  allowInsecureWebhookHttp: boolean;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  const rawGemini = process.env.GEMINI_API_KEY?.trim();
  const geminiApiKey =
    rawGemini && rawGemini !== 'MY_GEMINI_API_KEY' ? rawGemini : null;

  const rawKeySecret = process.env.KYA_KEY_ENCRYPTION_SECRET?.trim();
  const keyEncryptionSecret =
    rawKeySecret && rawKeySecret !== 'MY_KYA_KEY_ENCRYPTION_SECRET' && rawKeySecret.length >= 16
      ? rawKeySecret
      : null;

  const appUrl = process.env.APP_URL?.trim();
  const defaultIssuer =
    appUrl && appUrl !== 'MY_APP_URL' ? appUrl.replace(/\/+$/, '') : 'https://kya-trust.local';

  const rawCors = process.env.KYA_CORS_ORIGINS?.trim();
  const corsOrigins = rawCors
    ? rawCors.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  return {
    port: overrides.port ?? Number(process.env.PORT || 3000),
    nodeEnv,
    isProduction,
    dbPath: overrides.dbPath ?? path.resolve(process.cwd(), process.env.KYA_DB_PATH || './data/kya.db'),
    uploadDir:
      overrides.uploadDir ?? path.resolve(process.cwd(), process.env.KYA_UPLOAD_DIR || './uploads'),
    issuerId: overrides.issuerId ?? (process.env.KYA_ISSUER_ID?.trim() || defaultIssuer),
    geminiApiKey: overrides.geminiApiKey !== undefined ? overrides.geminiApiKey : geminiApiKey,
    keyEncryptionSecret:
      overrides.keyEncryptionSecret !== undefined
        ? overrides.keyEncryptionSecret
        : keyEncryptionSecret,
    corsOrigins: overrides.corsOrigins ?? corsOrigins,
    sessionTtlMs: overrides.sessionTtlMs ?? 1000 * 60 * 60 * 24 * 7, // 7 days
    allowInsecureWebhookHttp: overrides.allowInsecureWebhookHttp ?? !isProduction,
  };
}
