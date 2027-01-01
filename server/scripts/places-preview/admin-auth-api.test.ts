import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { SignJWT } from 'jose';
import { connectPreviewDatabase } from './database.js';
import { createPlacesApp, issuePreviewToken } from './app.js';

const { prisma: db } = connectPreviewDatabase();
const secret = randomBytes(32);
const users: string[] = [],
  servers: Server[] = [];
let mainBase: string, previewBase: string, cityId: string;
let verifiedId: string, unverifiedId: string;
let verifiedToken: string,
  unverifiedToken: string,
  regularToken: string,
  initialPasswordToken: string,
  disabledToken: string;
async function accessToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer('citywalk-access')
    .setAudience('citywalk-access')
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(secret);
}
async function start(main: boolean) {
  const app = main
    ? createPlacesApp(db, secret, true, undefined, [], 'citywalk-access')
    : createPlacesApp(db, secret, true);
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const a = server.address();
  assert.ok(a && typeof a !== 'string');
  return `http://127.0.0.1:${a.port}`;
}
async function request(base: string, path: string, token: string, method = 'GET') {
  const r = await fetch(base + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(method === 'POST'
      ? {
          body: JSON.stringify({
            cityId: 'unknown-city',
            categoryIds: ['sightseeing'],
            budgetPln: 100,
            maxMinutes: 60,
            walkingIntensity: 'low',
          }),
        }
      : {}),
  });
  return {
    status: r.status,
    cache: r.headers.get('cache-control'),
    body: (await r.json()) as { error?: { code: string }; data?: unknown },
  };
}
before(async () => {
  const city = await db.city.create({
    data: {
      name: 'Admin auth parity test',
      slug: randomUUID(),
      country: 'Polska',
      centerLatitude: 52.4,
      centerLongitude: 16.9,
    },
  });
  cityId = city.id;
  for (const kind of ['verified', 'unverified', 'regular', 'initial', 'disabled']) {
    const user = await db.user.create({
      data: {
        email: randomUUID() + '@example.test',
        passwordHash: 'not-a-real-password',
        displayName: 'Auth parity test',
        role: kind === 'regular' ? 'USER' : 'ADMIN',
        emailVerifiedAt: kind === 'unverified' ? null : new Date(),
        mustChangePassword: kind === 'initial',
        isActive: kind !== 'disabled',
      },
    });
    users.push(user.id);
    const token = await accessToken(user.id);
    if (kind === 'verified') {
      verifiedId = user.id;
      verifiedToken = token;
    }
    if (kind === 'unverified') {
      unverifiedId = user.id;
      unverifiedToken = token;
    }
    if (kind === 'regular') regularToken = token;
    if (kind === 'initial') initialPasswordToken = token;
    if (kind === 'disabled') disabledToken = token;
  }
  mainBase = await start(true);
  previewBase = await start(false);
});
after(async () => {
  for (const server of servers)
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  await db.user.deleteMany({ where: { id: { in: users } } });
  if (cityId) await db.city.delete({ where: { id: cityId } });
  await db.$disconnect();
});
test('main Places administration rejects unverified accounts across administrative endpoints', async () => {
  for (const [path, method] of [
    ['/api/v1/admin/places', 'GET'],
    ['/api/v1/admin/places/missing/planning', 'GET'],
    ['/api/v1/admin/places/missing/planning/history', 'GET'],
    ['/api/v1/admin/catalog/quality?cityId=' + cityId, 'GET'],
    ['/api/v1/admin/route-generator/diagnostics', 'POST'],
  ]) {
    const r = await request(mainBase, path!, unverifiedToken, method);
    assert.equal(r.status, 401);
    assert.equal(r.cache, 'no-store');
    assert.equal(r.body.error?.code, 'UNAUTHORIZED');
    assert.equal('data' in r.body, false);
  }
});
test('main Places administration retains verified administrator access, role and account guards', async () => {
  const path = '/api/v1/admin/catalog/quality?cityId=' + cityId;
  const success = await request(mainBase, path, verifiedToken);
  assert.equal(success.status, 200);
  assert.equal(success.cache, 'no-store');
  for (const [token, status] of [
    [regularToken, 403],
    [initialPasswordToken, 403],
    [disabledToken, 401],
  ] as const)
    assert.equal((await request(mainBase, path, token)).status, status);
});
test('isolated preview keeps synthetic administrator access but token issuers remain separate', async () => {
  const previewToken = await issuePreviewToken(unverifiedId, secret),
    path = '/api/v1/admin/catalog/quality?cityId=' + cityId;
  assert.equal((await request(previewBase, path, previewToken)).status, 200);
  assert.equal((await request(mainBase, path, previewToken)).status, 401);
  assert.equal((await request(previewBase, path, verifiedToken)).status, 401);
});
test('main Places administration rechecks verification and token invalidation on every request', async () => {
  const path = '/api/v1/admin/catalog/quality?cityId=' + cityId;
  const before = await db.user.findUniqueOrThrow({ where: { id: verifiedId } });
  try {
    await db.user.update({ where: { id: verifiedId }, data: { emailVerifiedAt: null } });
    assert.equal((await request(mainBase, path, verifiedToken)).status, 401);
    await db.user.update({
      where: { id: verifiedId },
      data: {
        emailVerifiedAt: before.emailVerifiedAt,
        tokensValidFrom: new Date(Date.now() + 60000),
      },
    });
    assert.equal((await request(mainBase, path, verifiedToken)).status, 401);
  } finally {
    await db.user.update({
      where: { id: verifiedId },
      data: { emailVerifiedAt: before.emailVerifiedAt, tokensValidFrom: before.tokensValidFrom },
    });
  }
});

async function requestHeader(base: string, header: string) {
  const r = await fetch(base + '/api/v1/admin/catalog/quality?cityId=' + cityId, {
    headers: { Authorization: header },
  });
  return { status: r.status, cache: r.headers.get('cache-control') };
}
test('Places accepts case-insensitive bearer schemes for main and isolated preview', async () => {
  const previewToken = await issuePreviewToken(unverifiedId, secret);
  for (const scheme of ['Bearer', 'bearer', 'BEARER', 'bEaReR']) {
    assert.equal((await requestHeader(mainBase, scheme + ' ' + verifiedToken)).status, 200);
    assert.equal((await requestHeader(previewBase, scheme + ' ' + previewToken)).status, 200);
  }
});
test('Places rejects missing, unsupported and ambiguous authorization headers', async () => {
  for (const header of [
    '',
    'Bearer',
    'Basic ' + verifiedToken,
    'Bearer ' + verifiedToken + ' extra',
    'Bearer ' + verifiedToken + ',' + verifiedToken,
  ]) {
    const r = await requestHeader(mainBase, header);
    assert.equal(r.status, 401);
    assert.equal(r.cache, 'no-store');
  }
});
test('case-insensitive schemes retain main account restrictions and issuer separation', async () => {
  const previewToken = await issuePreviewToken(unverifiedId, secret);
  for (const scheme of ['bearer', 'BEARER']) {
    for (const [token, expected] of [
      [unverifiedToken, 401],
      [regularToken, 403],
      [initialPasswordToken, 403],
      [disabledToken, 401],
      [previewToken, 401],
    ] as const) {
      assert.equal((await requestHeader(mainBase, scheme + ' ' + token)).status, expected);
    }
    assert.equal((await requestHeader(previewBase, scheme + ' ' + verifiedToken)).status, 401);
  }
});
