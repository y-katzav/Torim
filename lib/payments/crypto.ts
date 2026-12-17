import 'server-only';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';

// Two independent keys derived from PAYMENTS_SECRET_KEY.
const key = (purpose: 'enc' | 'mac') =>
  createHash('sha256').update(`${env.paymentsSecret()}:${purpose}`).digest();

const b64u = (b: Buffer) => b.toString('base64url');

/** AES-256-GCM. Output: v1.<iv>.<tag>.<ciphertext> (base64url). */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key('enc'), iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', b64u(iv), b64u(cipher.getAuthTag()), b64u(ct)].join('.');
}

export function decryptSecret(blob: string): string {
  const [v, iv, tag, ct] = blob.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unsupported secret format');
  const decipher = createDecipheriv('aes-256-gcm', key('enc'), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
}

/** Signed, expiring state that binds a tokenization session to one provider_clients row. */
export function signState(providerClientId: string, ttlSeconds = 30 * 60): string {
  const body = b64u(Buffer.from(JSON.stringify({ pc: providerClientId, exp: Math.floor(Date.now() / 1000) + ttlSeconds })));
  const sig = b64u(createHmac('sha256', key('mac')).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyState(state: string | null | undefined): string | null {
  if (!state) return null;
  const [body, sig] = state.split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', key('mac')).update(body).digest();
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const { pc, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof pc !== 'string' || typeof exp !== 'number' || exp < Date.now() / 1000) return null;
    return pc;
  } catch {
    return null;
  }
}
