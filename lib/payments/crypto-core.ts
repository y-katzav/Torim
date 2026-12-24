// Pure crypto helpers (secret passed in) so they can be unit-tested without
// env/server-only. lib/payments/crypto.ts binds these to PAYMENTS_SECRET_KEY.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Two independent keys derived from the master secret.
const key = (secret: string, purpose: 'enc' | 'mac') =>
  createHash('sha256').update(`${secret}:${purpose}`).digest();

const b64u = (b: Buffer) => b.toString('base64url');

/** AES-256-GCM. Output: v1.<iv>.<tag>.<ciphertext> (base64url). */
export function encryptWithSecret(secret: string, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret, 'enc'), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', b64u(iv), b64u(cipher.getAuthTag()), b64u(ct)].join('.');
}

export function decryptWithSecret(secret: string, blob: string): string {
  const parts = blob.split('.');
  if (parts.length !== 4) throw new Error('Unsupported secret format');
  const [v, iv, tag, ct] = parts;
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unsupported secret format');
  const ivBuf = Buffer.from(iv, 'base64url');
  const tagBuf = Buffer.from(tag, 'base64url');
  if (ivBuf.length !== 12 || tagBuf.length !== 16) throw new Error('Unsupported secret format');
  const decipher = createDecipheriv('aes-256-gcm', key(secret, 'enc'), ivBuf);
  decipher.setAuthTag(tagBuf);
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
}

export interface StatePayload {
  providerClientId: string;
  /** One-time nonce; only its SHA-256 hash is stored in the DB. */
  nonce: string;
  expiresAt: number; // unix seconds
}

export function newNonce(): string {
  return b64u(randomBytes(24));
}

export function hashNonce(nonce: string): string {
  return createHash('sha256').update(nonce).digest('hex');
}

/** Signed, expiring state that binds a tokenization session to one provider_clients row. */
export function signStateWithSecret(
  secret: string,
  providerClientId: string,
  nonce: string,
  ttlSeconds = 30 * 60,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const body = b64u(Buffer.from(JSON.stringify({ pc: providerClientId, n: nonce, exp: nowSeconds + ttlSeconds })));
  const sig = b64u(createHmac('sha256', key(secret, 'mac')).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyStateWithSecret(
  secret: string,
  state: string | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): StatePayload | null {
  if (!state || state.length > 512) return null;
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = createHmac('sha256', key(secret, 'mac')).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const { pc, n, exp } = parsed ?? {};
    if (typeof pc !== 'string' || typeof n !== 'string' || !n || typeof exp !== 'number') return null;
    if (exp < nowSeconds) return null;
    return { providerClientId: pc, nonce: n, expiresAt: exp };
  } catch {
    return null;
  }
}

/** Constant-time compare of a nonce against its stored SHA-256 hex hash. */
export function nonceMatchesHash(nonce: string, storedHashHex: string | null | undefined): boolean {
  if (!storedHashHex || !/^[0-9a-f]{64}$/.test(storedHashHex)) return false;
  const actual = Buffer.from(hashNonce(nonce), 'hex');
  const stored = Buffer.from(storedHashHex, 'hex');
  return actual.length === stored.length && timingSafeEqual(actual, stored);
}
