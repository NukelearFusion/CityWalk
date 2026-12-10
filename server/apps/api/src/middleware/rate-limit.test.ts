import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/limits_no_database';
process.env.JWT_SECRET = 'limits-test-only-secret-at-least-32-characters';
process.env.RECOVERY_EMAIL = 'limits-test@example.com';

const { accountKey } = await import('./rate-limit.js');

describe('per-account limiter key', () => {
  it('puts differently written forms of one address in one bucket', () => {
    assert.equal(
      accountKey({ email: ' Jan@Example.com ' }),
      accountKey({ email: 'jan@example.com' }),
    );
  });

  it('has no bucket for a request without an address', () => {
    assert.equal(accountKey({}), null);
    assert.equal(accountKey({ email: 42 }), null);
    assert.equal(accountKey({ email: '   ' }), null);
    assert.equal(accountKey(undefined), null);
  });
});
