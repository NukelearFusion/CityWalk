import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/tokens_no_database';
process.env.JWT_SECRET = 'tokens-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'tokens-test@example.com';

const { createAccessToken, verifyAccessToken, createRefreshToken, hashRefreshToken } =
  await import('./tokens.js');

describe('access tokens', () => {
  it('name the account', async () => {
    const claims = await verifyAccessToken(await createAccessToken('user_1'));
    assert.equal(claims?.sub, 'user_1');
    assert.equal(typeof claims?.issuedAt, 'number');
  });

  it('reject a tampered signature', async () => {
    const [header, payload] = (await createAccessToken('user_1')).split('.');
    assert.equal(await verifyAccessToken(`${header}.${payload}.AAAA`), null);
  });
});

describe('refresh tokens', () => {
  it('are opaque and never verify as access tokens', async () => {
    const token = createRefreshToken();
    assert.equal(await verifyAccessToken(token), null);
    assert.notEqual(createRefreshToken(), token);
  });

  it('are stored only as a digest', () => {
    const token = createRefreshToken();
    assert.match(hashRefreshToken(token), /^[0-9a-f]{64}$/);
    assert.notEqual(hashRefreshToken(token), token);
  });
});
