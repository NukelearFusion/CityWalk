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
const { createChallengeToken } = await import('../../lib/tokens.js');
const { installMemoryDb } = await import('../../test-support/memory-db.js');

type MemoryDb = ReturnType<typeof installMemoryDb>;

const PASSWORD = 'Spacer2026';
const WEB_ORIGIN = 'http://localhost:8081';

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
  base = `http://127.0.0.1:${address.port}/api/v1/auth`;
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

interface Call {
  timeoutMs?: number;
  body?: unknown;
  cookie?: string;
  bearer?: string;
  headers?: Record<string, string>;
}

async function call(method: string, path: string, options: Call = {}) {
  const headers: Record<string, string> = { ...options.headers };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.cookie) headers['cookie'] = options.cookie;
  if (options.bearer) headers['authorization'] = `Bearer ${options.bearer}`;

  const response = await fetch(base + path, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    cookie: response.headers.get('set-cookie') ?? '',
  };
}

/** `name=value` of the session cookie, ready to send back. */
const sessionCookie = (setCookie: string) => setCookie.split(';')[0] ?? '';

async function registerViaWeb(email = 'ola@example.com') {
  const response = await call('POST', '/register', {
    body: { email, password: PASSWORD, displayName: 'Ola' },
    headers: { origin: WEB_ORIGIN },
  });
  assert.equal(response.status, 201);
  return sessionCookie(response.cookie);
}

async function seedUser(overrides: Record<string, unknown> = {}) {
  return prisma.user.create({
    data: {
      email: 'jan@example.com',
      displayName: 'Jan',
      passwordHash: await hashPassword(PASSWORD),
      ...overrides,
    } as never,
  });
}

describe('registration', () => {
  it('opens a cookie session for the web client', async () => {
    const response = await call('POST', '/register', {
      body: { email: 'Ola@Example.com', password: PASSWORD, displayName: 'Ola' },
      headers: { origin: WEB_ORIGIN },
    });

    assert.equal(response.status, 201);
    assert.equal(response.body.user.email, 'ola@example.com');
    assert.equal(response.body.user.role, 'USER');
    assert.equal(response.body.session, undefined);
    assert.match(response.cookie, /citywalk_session=/);
    assert.match(response.cookie, /HttpOnly/i);

    const me = await call('GET', '/me', { cookie: sessionCookie(response.cookie) });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.displayName, 'Ola');
  });

  it('never stores the password itself', async () => {
    await registerViaWeb();
    const stored = db.rows.user[0]!['passwordHash'] as string;
    assert.ok(stored.startsWith('scrypt$'));
    assert.ok(!stored.includes(PASSWORD));
  });

  it('ignores an attempt to pick a role', async () => {
    const response = await call('POST', '/register', {
      body: { email: 'eve@example.com', password: PASSWORD, displayName: 'Eve', role: 'ADMIN' },
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.user.role, 'USER');
  });

  it('rejects a password built from the e-mail address', async () => {
    const response = await call('POST', '/register', {
      body: { email: 'katarzyna@example.com', password: 'Katarzyna1', displayName: 'Kasia' },
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('rejects a display name with control characters', async () => {
    const response = await call('POST', '/register', {
      body: { email: 'x@example.com', password: PASSWORD, displayName: 'Ola\u0000' },
    });
    assert.equal(response.status, 400);
  });

  it('reports a taken address as a conflict', async () => {
    await registerViaWeb();
    const response = await call('POST', '/register', {
      body: { email: 'ola@example.com', password: PASSWORD, displayName: 'Ola 2' },
    });
    assert.equal(response.status, 409);
  });
});

describe('sign-in', () => {
  it('answers the same for a wrong password and an unknown account', async () => {
    await seedUser();

    const wrongPassword = await call('POST', '/login', {
      body: { email: 'jan@example.com', password: 'Nieprawda1' },
    });
    const unknown = await call('POST', '/login', {
      body: { email: 'nobody@example.com', password: PASSWORD },
    });

    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(wrongPassword.body, unknown.body);
  });

  it('refuses a disabled account with the same message', async () => {
    await seedUser({ isActive: false });
    const response = await call('POST', '/login', {
      body: { email: 'jan@example.com', password: PASSWORD },
    });
    assert.equal(response.status, 401);
    assert.equal(response.body.error.message, 'Invalid e-mail or password');
  });

  it('records a cookie session for a traveller', async () => {
    await seedUser();
    const response = await call('POST', '/login', {
      body: { email: 'jan@example.com', password: PASSWORD },
      headers: { origin: WEB_ORIGIN, 'user-agent': 'Firefox' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.twoFactor, false);
    assert.equal(db.rows.session.length, 1);
    assert.equal(db.rows.session[0]!['transport'], 'COOKIE');
    assert.equal(db.rows.session[0]!['userAgent'], 'Firefox');
  });
});

describe('mobile sessions', () => {
  it('hand the token over in the body when a native app asks for it', async () => {
    await seedUser();
    const response = await call('POST', '/login', {
      body: { email: 'jan@example.com', password: PASSWORD },
      headers: { 'x-session-transport': 'bearer' },
    });

    assert.equal(response.status, 200);
    assert.equal(response.cookie, '');
    assert.equal(typeof response.body.session.token, 'string');
    assert.ok(Date.parse(response.body.session.expiresAt) > Date.now());
    assert.equal(db.rows.session[0]!['transport'], 'BEARER');

    const me = await call('GET', '/me', { bearer: response.body.session.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'jan@example.com');
  });

  it('are not issued to a browser page, which gets the httpOnly cookie instead', async () => {
    await seedUser();
    const response = await call('POST', '/login', {
      body: { email: 'jan@example.com', password: PASSWORD },
      headers: { 'x-session-transport': 'bearer', origin: WEB_ORIGIN },
    });

    assert.equal(response.status, 200);
    assert.equal(response.body.session, undefined);
    assert.match(response.cookie, /citywalk_session=/);
  });
});

describe('signing out', () => {
  it('makes the old cookie useless, not just forgotten', async () => {
    const cookie = await registerViaWeb();

    const logout = await call('POST', '/logout', { cookie, headers: { origin: WEB_ORIGIN } });
    assert.equal(logout.status, 204);

    const me = await call('GET', '/me', { cookie });
    assert.equal(me.status, 401);
  });

  it('everywhere ends the other sessions too', async () => {
    const first = await registerViaWeb();
    const second = await call('POST', '/login', {
      body: { email: 'ola@example.com', password: PASSWORD },
      headers: { 'x-session-transport': 'bearer' },
    });

    const logoutAll = await call('POST', '/logout-all', { cookie: first });
    assert.equal(logoutAll.status, 204);

    assert.equal((await call('GET', '/me', { cookie: first })).status, 401);
    assert.equal((await call('GET', '/me', { bearer: second.body.session.token })).status, 401);
  });

  it('rejects a token whose session expired', async () => {
    const cookie = await registerViaWeb();
    db.rows.session[0]!['expiresAt'] = new Date(Date.now() - 1000);

    assert.equal((await call('GET', '/me', { cookie })).status, 401);
  });
});

describe('session list', () => {
  it('shows the account its own sessions and marks the current one', async () => {
    const cookie = await registerViaWeb();
    await call('POST', '/login', {
      body: { email: 'ola@example.com', password: PASSWORD },
      headers: { 'x-session-transport': 'bearer', 'user-agent': 'CityWalk iOS' },
    });

    const list = await call('GET', '/sessions', { cookie });

    assert.equal(list.status, 200);
    assert.equal(list.body.data.length, 2);
    assert.equal(list.body.data.filter((s: { current: boolean }) => s.current).length, 1);
    assert.ok(list.body.data.some((s: { userAgent: string }) => s.userAgent === 'CityWalk iOS'));
  });

  it('revokes another session of the same account', async () => {
    const cookie = await registerViaWeb();
    const phone = await call('POST', '/login', {
      body: { email: 'ola@example.com', password: PASSWORD },
      headers: { 'x-session-transport': 'bearer' },
    });
    const phoneSession = db.rows.session.find((row) => row['transport'] === 'BEARER')!;

    const revoke = await call('DELETE', `/sessions/${phoneSession['id']}`, { cookie });

    assert.equal(revoke.status, 204);
    assert.equal((await call('GET', '/me', { bearer: phone.body.session.token })).status, 401);
    assert.equal((await call('GET', '/me', { cookie })).status, 200);
  });

  it('cannot touch a session of somebody else', async () => {
    const cookie = await registerViaWeb();
    await registerViaWeb('other@example.com');
    const foreign = db.rows.session[1]!;

    const revoke = await call('DELETE', `/sessions/${foreign['id']}`, { cookie });

    assert.equal(revoke.status, 404);
    assert.equal(foreign['revokedAt'], null);
  });
});

describe('profile', () => {
  it('changes the display name', async () => {
    const cookie = await registerViaWeb();
    const response = await call('PATCH', '/me', { cookie, body: { displayName: 'Aleksandra' } });

    assert.equal(response.status, 200);
    assert.equal(response.body.user.displayName, 'Aleksandra');
  });

  it('deletes a traveller account only with the current password', async () => {
    const cookie = await registerViaWeb();

    const wrong = await call('DELETE', '/me', { cookie, body: { password: 'Nieprawda1' } });
    assert.equal(wrong.status, 400);
    assert.equal(db.rows.user.length, 1);

    const right = await call('DELETE', '/me', { cookie, body: { password: PASSWORD } });
    assert.equal(right.status, 204);
    assert.equal(db.rows.user.length, 0);
  });

  it('does not let an administrator delete their own account here', async () => {
    const admin = await seedUser({ role: 'ADMIN' });
    await prisma.session.create({
      data: { userId: admin.id, transport: 'COOKIE', expiresAt: new Date(Date.now() + 60_000) },
    });
    const { createSessionToken } = await import('../../lib/tokens.js');
    const { token } = await createSessionToken(admin, db.rows.session[0]!['id'] as string);

    const response = await call('DELETE', '/me', {
      cookie: `citywalk_session=${token}`,
      body: { password: PASSWORD },
    });

    assert.equal(response.status, 403);
    assert.equal(db.rows.user.length, 1);
  });
});

describe('one-time codes', () => {
  async function adminWithChallenge(attempts: number) {
    const admin = await seedUser({ role: 'SUPER_ADMIN' });
    const challenge = await prisma.loginChallenge.create({
      data: {
        userId: admin.id,
        codeHash: await hashCode('123456'),
        attempts,
        expiresAt: new Date(Date.now() + 60_000),
      } as never,
    });
    return createChallengeToken(admin.id, challenge.id, 10);
  }

  it('accept the right code within the attempt limit', async () => {
    const challengeToken = await adminWithChallenge(2);
    const response = await call('POST', '/login/verify', {
      body: { challengeToken, code: '123456' },
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.user.role, 'SUPER_ADMIN');
  });

  it('refuse even the right code once the attempts are used up', async () => {
    const challengeToken = await adminWithChallenge(3);
    const response = await call('POST', '/login/verify', {
      body: { challengeToken, code: '123456' },
    });
    assert.equal(response.status, 400);
    assert.equal(db.rows.session.length, 0);
  });

  it('work only once', async () => {
    const challengeToken = await adminWithChallenge(0);
    const first = await call('POST', '/login/verify', { body: { challengeToken, code: '123456' } });
    const second = await call('POST', '/login/verify', {
      body: { challengeToken, code: '123456' },
    });
    assert.equal(first.status, 200);
    assert.equal(second.status, 400);
  });
});

describe('password recovery', () => {
  it('answers before the code is generated and mailed', async () => {
    await seedUser();
    // Stands in for a slow mail server: the transaction that creates the code never finishes.
    const original = prisma.$transaction;
    (prisma as unknown as { $transaction: unknown }).$transaction = () => new Promise(() => {});

    try {
      const started = Date.now();
      const response = await call('POST', '/reset/request', {
        body: { email: 'jan@example.com' },
        timeoutMs: 1000,
      });
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, { ok: true });
      assert.ok(Date.now() - started < 1000);
    } finally {
      (prisma as unknown as { $transaction: unknown }).$transaction = original;
    }
  });

  it('signs every session out once the password is replaced', async () => {
    const cookie = await registerViaWeb();
    const user = db.rows.user[0]!;
    await prisma.passwordReset.create({
      data: {
        userId: user['id'],
        codeHash: await hashCode('654321'),
        expiresAt: new Date(Date.now() + 60_000),
      } as never,
    });

    const response = await call('POST', '/reset/confirm', {
      body: { email: 'ola@example.com', code: '654321', newPassword: 'NoweHaslo2026' },
    });

    assert.equal(response.status, 200);
    assert.equal((await call('GET', '/me', { cookie })).status, 401);
  });
});
