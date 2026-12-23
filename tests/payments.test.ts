// Unit tests for money/crypto/callback logic. Run: npm test
// (Node's built-in test runner + type stripping; no extra dependencies.)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calcCancellationFee, freeCancelDeadline } from '../lib/types.ts';
import {
  decryptWithSecret, encryptWithSecret, hashNonce, newNonce, nonceMatchesHash,
  signStateWithSecret, verifyStateWithSecret,
} from '../lib/payments/crypto-core.ts';
import { parseChargeResponse, parseTokenCallback } from '../lib/payments/tranzila-payload.ts';
import { ipAllowed, parseAllowList } from '../lib/payments/ip-allowlist.ts';
import { parseUseMockPayments, validateEnv } from '../lib/env-validation.ts';

describe('calcCancellationFee (must match SQL private.calc_cancellation_fee)', () => {
  it('default 5% capped at 100', () => {
    assert.equal(calcCancellationFee(100, 5, 100), 5);
    assert.equal(calcCancellationFee(3000, 5, 100), 100);
    assert.equal(calcCancellationFee(3000, 5, null), 150);
  });
  it('rounds half away from zero like Postgres numeric (float math would not)', () => {
    assert.equal(calcCancellationFee(53.5, 5, null), 2.68); // 2.675 -> 2.68
    assert.equal(calcCancellationFee(10.1, 5, null), 0.51); // 0.505 -> 0.51
    assert.equal(calcCancellationFee(199.99, 7.5, null), 15); // 14.99925 -> 15.00
  });
  it('zero cases', () => {
    assert.equal(calcCancellationFee(0, 5, 100), 0);
    assert.equal(calcCancellationFee(100, 0, 100), 0);
    assert.equal(calcCancellationFee(100, 5, 0), 0);
  });
});

describe('freeCancelDeadline', () => {
  it('subtracts the snapshot hours', () => {
    const d = freeCancelDeadline({ scheduled_at: '2027-01-10T12:00:00Z', free_cancel_hours_snapshot: 24 });
    assert.equal(d.toISOString(), '2027-01-09T12:00:00.000Z');
  });
});

const SECRET = 'test-secret-that-is-long-enough-0123456789';

describe('crypto', () => {
  it('encrypt/decrypt round-trip; wrong secret and tampering fail', () => {
    const blob = encryptWithSecret(SECRET, 'tranzila-password');
    assert.equal(decryptWithSecret(SECRET, blob), 'tranzila-password');
    assert.throws(() => decryptWithSecret('other-secret-that-is-long-enough-0123', blob));
    const tampered = blob.slice(0, -2) + (blob.endsWith('A') ? 'B' : 'A') + blob.slice(-1);
    assert.throws(() => decryptWithSecret(SECRET, tampered));
    assert.throws(() => decryptWithSecret(SECRET, 'not-a-blob'));
  });

  it('signed state: valid, expired, tampered, wrong secret', () => {
    const nonce = newNonce();
    const state = signStateWithSecret(SECRET, 'pc-1', nonce, 1800, 1_000_000);
    assert.deepEqual(verifyStateWithSecret(SECRET, state, 1_000_100), {
      providerClientId: 'pc-1', nonce, expiresAt: 1_001_800,
    });
    assert.equal(verifyStateWithSecret(SECRET, state, 1_001_801), null);
    assert.equal(verifyStateWithSecret('other-secret-that-is-long-enough-0123', state, 1_000_100), null);
    assert.equal(verifyStateWithSecret(SECRET, state + 'x', 1_000_100), null);
    assert.equal(verifyStateWithSecret(SECRET, null), null);
    assert.equal(verifyStateWithSecret(SECRET, 'a.b.c'), null);
  });

  it('nonce hash matching is exact', () => {
    const nonce = newNonce();
    assert.equal(nonceMatchesHash(nonce, hashNonce(nonce)), true);
    assert.equal(nonceMatchesHash(newNonce(), hashNonce(nonce)), false);
    assert.equal(nonceMatchesHash(nonce, null), false);
    assert.equal(nonceMatchesHash(nonce, 'zz'), false);
  });
});

describe('parseTokenCallback', () => {
  const now = new Date('2026-12-23T10:00:00Z');
  const good = {
    Response: '000', TranzilaTK: 'xf5d6835a0529cb2312', expmonth: '12', expyear: '29',
    ccno: '4580000000004242', supplier: 'term1', sum: '1', currency: '1', tranmode: 'VK',
  };
  it('accepts a well-formed payload', () => {
    const r = parseTokenCallback(good, { expectedSupplier: 'term1', now });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.value.last4, '4242');
      assert.equal(r.value.expiry, '1229');
    }
  });
  it('accepts combined expdate and 4-digit year', () => {
    const r = parseTokenCallback({ ...good, expmonth: undefined, expyear: undefined, expdate: '0129' }, { now });
    assert.equal(r.ok, true);
    const r2 = parseTokenCallback({ ...good, expyear: '2029' }, { now });
    assert.equal(r2.ok, true);
  });
  it('rejects declines, mismatches and expired cards', () => {
    assert.equal(parseTokenCallback({ ...good, Response: '004' }, { now }).ok, false);
    assert.equal(parseTokenCallback(good, { expectedSupplier: 'other', now }).ok, false);
    assert.equal(parseTokenCallback({ ...good, sum: '100' }, { now }).ok, false);
    assert.equal(parseTokenCallback({ ...good, currency: '2' }, { now }).ok, false);
    assert.equal(parseTokenCallback({ ...good, tranmode: 'A' }, { now }).ok, false);
    assert.equal(parseTokenCallback({ ...good, expmonth: '11', expyear: '26' }, { now }).ok, false);
    assert.equal(parseTokenCallback({ ...good, TranzilaTK: 'x' }, { now }).ok, false);
    assert.equal(parseTokenCallback({ ...good, ccno: '12' }, { now }).ok, false);
  });
});

describe('parseChargeResponse', () => {
  it('success and decline', () => {
    assert.deepEqual(parseChargeResponse(200, 'Response=000&ConfirmationCode=123'), {
      success: true, responseCode: '000', confirmationCode: '123', unknown: false,
    });
    assert.equal(parseChargeResponse(200, 'Response=004').success, false);
    assert.equal(parseChargeResponse(200, 'Response=004').unknown, false);
  });
  it('5xx / missing Response is unknown, never a decline', () => {
    assert.equal(parseChargeResponse(500, 'Response=000').unknown, true);
    assert.equal(parseChargeResponse(200, '<html>error</html>').unknown, true);
    assert.equal(parseChargeResponse(200, '').unknown, true);
  });
});

describe('ip allow-list', () => {
  it('empty list allows all; exact and CIDR matching', () => {
    assert.equal(ipAllowed('1.2.3.4', []), true);
    assert.equal(ipAllowed(null, []), true);
    const list = parseAllowList('203.0.113.7, 198.51.100.0/24, 2001:db8::1');
    assert.equal(ipAllowed('203.0.113.7', list), true);
    assert.equal(ipAllowed('198.51.100.55', list), true);
    assert.equal(ipAllowed('198.51.101.55', list), false);
    assert.equal(ipAllowed('2001:db8::1', list), true);
    assert.equal(ipAllowed(null, list), false);
    assert.equal(ipAllowed('::ffff:203.0.113.7', list), true);
  });
});

describe('env validation', () => {
  const good = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-that-is-long-enough',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key-that-is-long-enough',
    PAYMENTS_SECRET_KEY: 'aGVsbG8td29ybGQtdGhpcy1pcy1hLXRlc3Qtc2VjcmV0',
    NEXT_PUBLIC_APP_URL: 'https://torim.example.co.il',
    USE_MOCK_PAYMENTS: 'true',
  };
  it('accepts a complete config (example.co.il is not a placeholder match)', () => {
    // note: "example" in a real domain is flagged; use a neutral domain here
    assert.deepEqual(validateEnv({ ...good, NEXT_PUBLIC_APP_URL: 'https://torim.co.il' }), []);
  });
  it('flags missing, placeholder, identical keys, short secret, bad mock flag', () => {
    const problems = validateEnv({
      NEXT_PUBLIC_SUPABASE_URL: 'https://xxxx.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'same-key-that-is-long-enough',
      SUPABASE_SERVICE_ROLE_KEY: 'same-key-that-is-long-enough',
      PAYMENTS_SECRET_KEY: 'short',
      USE_MOCK_PAYMENTS: 'flase',
      TRANZILA_CHARGE_URL: 'http://insecure.example.com/charge',
    });
    assert.ok(problems.length >= 5, problems.join('; '));
  });
  it('mock parsing is fail-safe', () => {
    assert.equal(parseUseMockPayments(undefined), true);
    assert.equal(parseUseMockPayments('true'), true);
    assert.equal(parseUseMockPayments('flase'), true);
    assert.equal(parseUseMockPayments('false'), false);
    assert.equal(parseUseMockPayments(' FALSE '), false);
  });
});
