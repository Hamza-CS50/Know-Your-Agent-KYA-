import crypto from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function randomToken(length = 12): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CROCKFORD[bytes[i] % CROCKFORD.length];
  }
  return out;
}

export function generateId(prefix: string): string {
  return `${prefix}_${randomToken(12).toLowerCase()}`;
}

export function generateKyaAgentId(): string {
  return `kya_agent_${randomToken(12)}`;
}

export function generateCredentialId(): string {
  return `kya_cred_${randomToken(12)}`;
}

export function generateOpaqueSecret(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(24).toString('base64url')}`;
}

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalizeJson).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(',')}}`;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmacSha256Hex(secret: string, input: string | Buffer): string {
  return crypto.createHmac('sha256', secret).update(input).digest('hex');
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const derived = crypto.scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(`kya:aes256gcm:${secret}`).digest();
}

export function encryptPrivatePem(pem: string, masterSecret: string): string {
  const key = deriveAesKey(masterSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(pem, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptPrivatePem(encoded: string, masterSecret: string): string {
  const parts = encoded.split(':');
  if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') {
    throw new Error('Invalid encrypted private key envelope');
  }
  const iv = Buffer.from(parts[2], 'base64url');
  const tag = Buffer.from(parts[3], 'base64url');
  const ciphertext = Buffer.from(parts[4], 'base64url');
  const key = deriveAesKey(masterSecret);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

export function generateEd25519KeyPair(): {
  kid: string;
  publicKeyPem: string;
  privateKeyPem: string;
  publicJwk: Record<string, unknown>;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const publicJwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
  const kid = `kya_key_${sha256Hex(publicKeyPem).slice(0, 16)}`;
  return { kid, publicKeyPem, privateKeyPem, publicJwk: { ...publicJwk, kid, use: 'sig', alg: 'EdDSA' } };
}

export function signEd25519Jws(
  kid: string,
  privateKeyPem: string,
  payload: Record<string, unknown>,
): { jws: string; canonicalHash: string; signatureB64: string } {
  const header = { alg: 'EdDSA', typ: 'kya+vc', kid };
  const headerB64 = Buffer.from(canonicalizeJson(header), 'utf8').toString('base64url');
  const canonicalPayload = canonicalizeJson(payload);
  const canonicalHash = sha256Hex(canonicalPayload);
  const payloadB64 = Buffer.from(canonicalPayload, 'utf8').toString('base64url');
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const sig = crypto.sign(null, signingInput, crypto.createPrivateKey(privateKeyPem));
  const signatureB64 = sig.toString('base64url');
  return {
    jws: `${headerB64}.${payloadB64}.${signatureB64}`,
    canonicalHash,
    signatureB64,
  };
}

export function verifyEd25519Jws(
  jws: string,
  getPublicKeyPemByKid: (kid: string) => string | null,
): {
  valid: boolean;
  header?: { alg: string; typ: string; kid: string };
  payload?: Record<string, unknown>;
  canonicalHash?: string;
  reason?: string;
} {
  const parts = jws.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Malformed JWS envelope' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg: string; typ: string; kid: string };
  let payload: Record<string, unknown>;
  let payloadBytes: Buffer;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payloadBytes = Buffer.from(payloadB64, 'base64url');
    payload = JSON.parse(payloadBytes.toString('utf8'));
  } catch {
    return { valid: false, reason: 'Unable to parse JWS header or payload' };
  }

  if (header.alg !== 'EdDSA' || !header.kid) {
    return { valid: false, header, reason: 'Unsupported signature algorithm or missing kid' };
  }

  const publicKeyPem = getPublicKeyPemByKid(header.kid);
  if (!publicKeyPem) {
    return { valid: false, header, payload, reason: 'Unknown signing key ID (kid)' };
  }

  try {
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
    const sigBuf = Buffer.from(sigB64, 'base64url');
    const ok = crypto.verify(null, signingInput, crypto.createPublicKey(publicKeyPem), sigBuf);
    const canonicalHash = sha256Hex(canonicalizeJson(payload));
    return {
      valid: ok,
      header,
      payload,
      canonicalHash,
      ...(ok ? {} : { reason: 'Ed25519 signature verification failed' }),
    };
  } catch {
    return { valid: false, header, payload, reason: 'Cryptographic signature verification error' };
  }
}

export function buildAuditEventHash(event: {
  seq: number;
  organizationId: string;
  id: string;
  agentId: string | null;
  actorId: string | null;
  actorName: string;
  eventType: string;
  previousState: string;
  newState: string;
  evidenceRef: string | null;
  correlationId: string;
  prevHash: string;
  createdAt: string;
}): string {
  return sha256Hex(canonicalizeJson(event));
}
