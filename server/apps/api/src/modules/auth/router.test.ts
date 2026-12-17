import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { Server } from 'node:http';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/auth_no_database';
process.env.JWT_SECRET = 'auth-test-only-secret-at-least-32-characters-long';
process.env.RECOVERY_EMAIL = 'auth-test@example.com';
process.env.CORS_ORIGINS = 'http://localhost:8081';

const { createApp } = await import('../../app.js');
const { prisma, disconnectPrisma } = await import('../../lib/prisma.js');
const { hashPassword } = await import('../../lib/password.js');
const { hashCode } = await import('../../lib/codes.js');
const { installMemoryDb } = await import('../../test-support/memory-db.js');

type MemoryDb = ReturnType<typeof installMemoryDb>;

/** Request examples from docs/api/openapi.yaml. */
const EMAIL = 'user@example.com';
const PASSWORD = 'a-long-example-password';
const NEW_PASSWORD = 'another-long-example-password';

let server: Server;
let base: string;
let db: MemoryDb;

before(async () => {
  await new Promise<void>((resolve, reject) => {
    server = createApp().listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = `http://127.0.0.1:${address.port}/api/v1`;
});

beforeEach(() => {
  db?.restore();
  db = installMemoryDb(prisma);
});

after(async () => {
  db?.restore();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await disconnectPrisma();
});

async function call(method: string, path: string, body?: unknown, bearer?: string) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (bearer) headers['Authorization'] = `Bearer ${bearer}`;
  const response = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- arbitrary response bodies
    json: (text ? JSON.parse(text) : undefined) as Record<string, any> | undefined,
  };
}

async function addUser(options: { verified?: boolean; role?: string; password?: string } = {}) {
  return prisma.user.create({
    data: {
      email: EMAIL,
      displayName: 'user',
      passwordHash: await hashPassword(options.password ?? PASSWORD),
      role: (options.role ?? 'USER') as 'USER',
      emailVerifiedAt: options.verified === false ? null : new Date(),
    },
  });
}

async function login() {
  const response = await call('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  assert.equal(response.status, 200);
  return response.json!.data as {
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: string;
  };
}

describe('POST /auth/register', () => {
  it('accepts the contract example with a generic 202 and no session', async () => {
    const response = await call('POST', '/auth/register', { email: EMAIL, password: PASSWORD });
    assert.equal(response.status, 202);
    assert.deepEqual(response.json, { data: { verificationRequired: true } });
    assert.equal(response.headers.get('cache-control'), 'no-store');

    const [user] = db.rows.user;
    assert.equal(user!['email'], EMAIL);
    assert.equal(user!['role'], 'USER');
    assert.equal(user!['emailVerifiedAt'], null);
    assert.equal(user!['displayName'], 'user');
    assert.ok(user!['verificationCodeHash']);
    assert.equal(db.rows.session.length, 0);
  });

  it('normalises the address and gives an existing one the same answer, unchanged', async () => {
    const existing = await addUser();
    const response = await call('POST', '/auth/register', {
      email: '  USER@Example.com ',
      password: 'a-different-long-password',
    });
    assert.equal(response.status, 202);
    assert.deepEqual(response.json, { data: { verificationRequired: true } });
    assert.equal(db.rows.user.length, 1);
    assert.equal(db.rows.user[0]!['passwordHash'], existing.passwordHash);
  });

  it('rejects displayName and other unknown fields', async () => {
    const response = await call('POST', '/auth/register', {
      email: EMAIL,
      password: PASSWORD,
      displayName: 'Vasya',
    });
    assert.equal(response.status, 400);
    assert.equal(response.json!.error.code, 'VALIDATION_ERROR');
  });

  it('applies the 12-character password policy', async () => {
    const response = await call('POST', '/auth/register', { email: EMAIL, password: 'short' });
    assert.equal(response.status, 400);
    assert.equal(response.json!.error.issues[0].path, 'password');
  });
});

describe('POST /auth/verify-email', () => {
  async function pending(code: string) {
    const user = await addUser({ verified: false });
    db.rows.user[0]!['verificationCodeHash'] = await hashCode(code);
    db.rows.user[0]!['verificationExpiresAt'] = new Date(Date.now() + 600_000);
    return user;
  }

  it('verifies with the latest code and grants no session', async () => {
    await pending('012345');
    const response = await call('POST', '/auth/verify-email', { email: EMAIL, code: '012345' });
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, { data: { emailVerified: true } });
    assert.ok(db.rows.user[0]!['emailVerifiedAt']);
    assert.equal(db.rows.user[0]!['verificationCodeHash'], null);
    assert.equal(db.rows.session.length, 0);
  });

  it('answers wrong, unknown and used codes with the same 400', async () => {
    await pending('012345');
    const wrong = await call('POST', '/auth/verify-email', { email: EMAIL, code: '999999' });
    const unknown = await call('POST', '/auth/verify-email', {
      email: 'nobody@example.com',
      code: '012345',
    });
    await call('POST', '/auth/verify-email', { email: EMAIL, code: '012345' });
    const used = await call('POST', '/auth/verify-email', { email: EMAIL, code: '012345' });
    for (const response of [wrong, unknown, used]) {
      assert.equal(response.status, 400);
      assert.equal(response.json!.error.code, 'INVALID_VERIFICATION_CODE');
    }
  });

  it('consumes the code after five failed attempts', async () => {
    await pending('012345');
    for (let i = 0; i < 5; i++)
      await call('POST', '/auth/verify-email', { email: EMAIL, code: '999999' });
    const response = await call('POST', '/auth/verify-email', { email: EMAIL, code: '012345' });
    assert.equal(response.status, 400);
    assert.equal(response.json!.error.code, 'INVALID_VERIFICATION_CODE');
  });

  it('rejects an expired code', async () => {
    await pending('012345');
    db.rows.user[0]!['verificationExpiresAt'] = new Date(Date.now() - 1);
    const response = await call('POST', '/auth/verify-email', { email: EMAIL, code: '012345' });
    assert.equal(response.status, 400);
  });
});

describe('POST /auth/resend-verification', () => {
  it('replaces the code of an unverified account', async () => {
    await addUser({ verified: false });
    db.rows.user[0]!['verificationCodeHash'] = 'old';
    const response = await call('POST', '/auth/resend-verification', { email: EMAIL });
    assert.equal(response.status, 202);
    assert.deepEqual(response.json, { data: { verificationRequired: true } });
    assert.notEqual(db.rows.user[0]!['verificationCodeHash'], 'old');
  });

  it('answers unknown addresses the same way', async () => {
    const response = await call('POST', '/auth/resend-verification', {
      email: 'nobody@example.com',
    });
    assert.equal(response.status, 202);
  });
});

describe('POST /auth/login', () => {
  it('returns the TokenSession of the contract', async () => {
    await addUser();
    const response = await call('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const data = response.json!.data;
    assert.deepEqual(Object.keys(data).sort(), [
      'accessToken',
      'expiresIn',
      'refreshExpiresAt',
      'refreshToken',
      'tokenType',
    ]);
    assert.equal(data.tokenType, 'Bearer');
    assert.equal(data.expiresIn, 900);
    const ttl = new Date(data.refreshExpiresAt).getTime() - Date.now();
    assert.ok(ttl > 604_700_000 && ttl <= 604_800_000);
    assert.notEqual(db.rows.session[0]!['refreshTokenHash'], data.refreshToken);
  });

  it('shares one 401 for a wrong password and an unknown account', async () => {
    await addUser();
    const wrong = await call('POST', '/auth/login', { email: EMAIL, password: 'wrong-password' });
    const unknown = await call('POST', '/auth/login', {
      email: 'nobody@example.com',
      password: PASSWORD,
    });
    for (const response of [wrong, unknown]) {
      assert.equal(response.status, 401);
      assert.equal(response.json!.error.code, 'UNAUTHORIZED');
      assert.equal(response.headers.get('www-authenticate'), 'Bearer');
    }
  });

  it('reveals EMAIL_NOT_VERIFIED only after a correct password', async () => {
    await addUser({ verified: false });
    const response = await call('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
    assert.equal(response.status, 403);
    assert.equal(response.json!.error.code, 'EMAIL_NOT_VERIFIED');
  });
});

describe('GET /user/me', () => {
  it('restores the identity with the access token', async () => {
    const user = await addUser();
    const { accessToken } = await login();
    const response = await call('GET', '/user/me', undefined, accessToken);
    assert.equal(response.status, 200);
    assert.deepEqual(response.json, {
      data: { id: user.id, email: EMAIL, emailVerified: true, role: 'user' },
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });

  it('maps administrators to role admin', async () => {
    await addUser({ role: 'SUPER_ADMIN' });
    const { accessToken } = await login();
    const response = await call('GET', '/user/me', undefined, accessToken);
    assert.equal(response.json!.data.role, 'admin');
  });

  it('never accepts a refresh token as a bearer credential', async () => {
    await addUser();
    const { refreshToken } = await login();
    const response = await call('GET', '/user/me', undefined, refreshToken);
    assert.equal(response.status, 401);
  });

  it('rejects unknown query fields', async () => {
    await addUser();
    const { accessToken } = await login();
    const response = await call('GET', '/user/me?x=1', undefined, accessToken);
    assert.equal(response.status, 400);
  });
});

describe('POST /auth/refresh and /auth/logout', () => {
  it('issues new access with the same refresh token and expiry', async () => {
    await addUser();
    const session = await login();
    const response = await call('POST', '/auth/refresh', { refreshToken: session.refreshToken });
    assert.equal(response.status, 200);
    assert.equal(response.json!.data.refreshToken, session.refreshToken);
    assert.equal(response.json!.data.refreshExpiresAt, session.refreshExpiresAt);
    assert.equal(response.json!.data.expiresIn, 900);
  });

  it('logout revokes that session only, repeatably', async () => {
    await addUser();
    const first = await login();
    const second = await login();
    const logout = await call('POST', '/auth/logout', { refreshToken: first.refreshToken });
    assert.equal(logout.status, 204);
    assert.equal(
      (await call('POST', '/auth/logout', { refreshToken: first.refreshToken })).status,
      204,
    );
    assert.equal(
      (await call('POST', '/auth/logout', { refreshToken: 'unknown-token' })).status,
      204,
    );
    assert.equal(
      (await call('POST', '/auth/refresh', { refreshToken: first.refreshToken })).status,
      401,
    );
    assert.equal(
      (await call('POST', '/auth/refresh', { refreshToken: second.refreshToken })).status,
      200,
    );
  });
});

describe('POST /auth/change-password', () => {
  it('invalidates every credential, the caller included, and issues none', async () => {
    await addUser();
    const session = await login();
    const response = await call(
      'POST',
      '/auth/change-password',
      { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
      session.accessToken,
    );
    assert.equal(response.status, 204);
    assert.equal((await call('GET', '/user/me', undefined, session.accessToken)).status, 401);
    assert.equal(
      (await call('POST', '/auth/refresh', { refreshToken: session.refreshToken })).status,
      401,
    );
    const relogin = await call('POST', '/auth/login', { email: EMAIL, password: NEW_PASSWORD });
    assert.equal(relogin.status, 200);
  });

  it('reports CURRENT_PASSWORD_INVALID and an unchanged new password', async () => {
    await addUser();
    const { accessToken } = await login();
    const wrong = await call(
      'POST',
      '/auth/change-password',
      { currentPassword: 'wrong-password', newPassword: NEW_PASSWORD },
      accessToken,
    );
    assert.equal(wrong.status, 400);
    assert.equal(wrong.json!.error.code, 'CURRENT_PASSWORD_INVALID');

    const same = await call(
      'POST',
      '/auth/change-password',
      { currentPassword: PASSWORD, newPassword: PASSWORD },
      accessToken,
    );
    assert.equal(same.status, 400);
    assert.equal(same.json!.error.code, 'VALIDATION_ERROR');
    assert.equal(same.json!.error.issues[0].path, 'newPassword');
  });

  it('requires the access bearer', async () => {
    const response = await call('POST', '/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    assert.equal(response.status, 401);
  });
});
