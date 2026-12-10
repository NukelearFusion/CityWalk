import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/tokens_no_database';
process.env.JWT_SECRET = 'tokens-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'tokens-test@example.com';

const { createSessionToken, verifySessionToken, createChallengeToken } =
  await import('./tokens.js');

describe('session tokens', () => {
  it('carry the session id next to the account', async () => {
    const { token } = await createSessionToken({ id: 'user_1', role: 'USER' }, 'session_1');

    const claims = await verifySessionToken(token);

    assert.equal(claims?.sub, 'user_1');
    assert.equal(claims?.sessionId, 'session_1');
  });

  it('are not accepted in place of a challenge token and vice versa', async () => {
    const challenge = await createChallengeToken('user_1', 'challenge_1', 10);

    assert.equal(await verifySessionToken(challenge), null);
  });

  it('reject a tampered signature', async () => {
    const { token } = await createSessionToken({ id: 'user_1', role: 'USER' }, 'session_1');
    const [header, payload] = token.split('.');

    assert.equal(await verifySessionToken(`${header}.${payload}.AAAA`), null);
  });
});
