import 'server-only';
import { env } from '@/lib/env';
import {
  decryptWithSecret, encryptWithSecret, hashNonce, newNonce, nonceMatchesHash,
  signStateWithSecret, verifyStateWithSecret, type StatePayload,
} from './crypto-core';

export { hashNonce, newNonce, nonceMatchesHash, type StatePayload };

/** AES-256-GCM encryption of a provider's TranzilaPW (key from PAYMENTS_SECRET_KEY). */
export const encryptSecret = (plain: string) => encryptWithSecret(env.paymentsSecret(), plain);
export const decryptSecret = (blob: string) => decryptWithSecret(env.paymentsSecret(), blob);

/**
 * Signed, expiring, one-time state binding a tokenization session to one
 * provider_clients row. The nonce hash must be stored in the DB by the setup
 * route and consumed by the callback (see tranzila.ts).
 */
export const signState = (providerClientId: string, nonce: string, ttlSeconds = 30 * 60) =>
  signStateWithSecret(env.paymentsSecret(), providerClientId, nonce, ttlSeconds);

export const verifyState = (state: string | null | undefined): StatePayload | null =>
  verifyStateWithSecret(env.paymentsSecret(), state);
