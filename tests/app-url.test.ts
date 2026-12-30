// App base URL resolution (invite links, payment iframe). Run: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { codespaceUrl, resolveAppUrl } from '../lib/env-validation.ts';

const CS = { CODESPACE_NAME: 'urban-telegram-abc123', GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: 'app.github.dev' };

describe('codespaceUrl', () => {
  it('builds the forwarded address for port 3000 by default', () => {
    assert.equal(codespaceUrl(CS), 'https://urban-telegram-abc123-3000.app.github.dev');
  });
  it('uses PORT when set', () => {
    assert.equal(codespaceUrl({ ...CS, PORT: '3001' }), 'https://urban-telegram-abc123-3001.app.github.dev');
  });
  it('is null outside Codespaces or with odd values', () => {
    assert.equal(codespaceUrl({}), null);
    assert.equal(codespaceUrl({ ...CS, CODESPACE_NAME: 'evil.com/x' }), null);
  });
});

describe('resolveAppUrl', () => {
  it('explicit public URL always wins', () => {
    assert.equal(resolveAppUrl({ ...CS, NEXT_PUBLIC_APP_URL: 'https://torim.co.il/' }), 'https://torim.co.il');
  });
  it('localhost inside Codespaces becomes the Codespace address', () => {
    assert.equal(resolveAppUrl({ ...CS, NEXT_PUBLIC_APP_URL: 'http://localhost:3000' }), 'https://urban-telegram-abc123-3000.app.github.dev');
  });
  it('empty inside Codespaces becomes the Codespace address', () => {
    assert.equal(resolveAppUrl({ ...CS }), 'https://urban-telegram-abc123-3000.app.github.dev');
  });
  it('localhost outside Codespaces stays localhost', () => {
    assert.equal(resolveAppUrl({ NEXT_PUBLIC_APP_URL: 'http://localhost:3000' }), 'http://localhost:3000');
    assert.equal(resolveAppUrl({}), 'http://localhost:3000');
  });
});
