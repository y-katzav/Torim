// Same-origin (CSRF) check and relative redirects behind forwarding proxies. Run: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assertSitePath, isSameOrigin } from '../lib/origin-core.ts';

const CODESPACE = 'https://urban-telegram-abc-3000.app.github.dev';

// What Next.js hands a route handler behind Codespaces: nextUrl is localhost,
// the real address only appears in the forwarded headers.
function req(headers: Record<string, string>) {
  return { headers: new Headers(headers), nextUrl: { host: 'localhost:3000' } };
}

describe('isSameOrigin', () => {
  it('accepts the Codespaces address via X-Forwarded-Host', () => {
    assert.equal(isSameOrigin(req({ origin: CODESPACE, host: 'localhost:3000', 'x-forwarded-host': 'urban-telegram-abc-3000.app.github.dev' })), true);
  });
  it('accepts plain localhost', () => {
    assert.equal(isSameOrigin(req({ origin: 'http://localhost:3000', host: 'localhost:3000' })), true);
  });
  it('accepts requests without Origin (same-origin GET/HEAD style)', () => {
    assert.equal(isSameOrigin(req({ host: 'localhost:3000' })), true);
  });
  it('rejects another site', () => {
    assert.equal(isSameOrigin(req({ origin: 'https://evil.example', host: 'localhost:3000', 'x-forwarded-host': 'urban-telegram-abc-3000.app.github.dev' }), CODESPACE), false);
  });
  it('rejects a lookalike host', () => {
    assert.equal(isSameOrigin(req({ origin: 'https://urban-telegram-abc-3000.app.github.dev.evil.example', host: 'localhost:3000', 'x-forwarded-host': 'urban-telegram-abc-3000.app.github.dev' })), false);
  });
  it('rejects a malformed Origin', () => {
    assert.equal(isSameOrigin(req({ origin: 'null', host: 'localhost:3000' })), false);
  });
});

describe('assertSitePath (redirect targets)', () => {
  it('keeps same-site paths as-is', () => {
    assert.equal(assertSitePath('/client?notice=invite_ok'), '/client?notice=invite_ok');
  });
  it('refuses absolute or protocol-relative targets (no open redirect)', () => {
    assert.throws(() => assertSitePath('https://evil.example'));
    assert.throws(() => assertSitePath('//evil.example'));
    assert.throws(() => assertSitePath('/\\evil.example'));
  });
});
