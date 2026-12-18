import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * A small in-memory stand-in for the Prisma delegates the auth module uses.
 *
 * Supports only what those queries need: equality, null, `gt`/`gte`/`lt`/`in`
 * filters, `increment`, `include: { user: true }` and interactive
 * transactions (run without isolation, which is enough for single-request tests).
 */

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

const TABLES = ['user', 'session', 'loginChallenge', 'passwordReset', 'knownDevice'] as const;
type Table = (typeof TABLES)[number];

const DEFAULTS: Record<Table, () => Row> = {
  user: () => ({
    role: 'USER',
    isActive: true,
    mustChangePassword: false,
    tokensValidFrom: new Date(Date.now() - 1000),
    emailVerifiedAt: null,
    verificationCodeHash: null,
    verificationExpiresAt: null,
    verificationAttempts: 0,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }),
  session: () => ({
    userAgent: '',
    createdAt: new Date(),
    lastSeenAt: new Date(),
    revokedAt: null,
    refreshTokenHash: null,
  }),
  loginChallenge: () => ({ attempts: 0, usedAt: null, deviceHash: null, createdAt: new Date() }),
  passwordReset: () => ({ attempts: 0, usedAt: null, createdAt: new Date() }),
  knownDevice: () => ({ label: '', lastSeenAt: new Date(), createdAt: new Date() }),
};

function matchesValue(actual: unknown, expected: unknown): boolean {
  if (expected === null) return actual === null || actual === undefined;
  if (expected instanceof Date)
    return actual instanceof Date && actual.getTime() === expected.getTime();
  if (typeof expected === 'object' && expected !== null && !Array.isArray(expected)) {
    const filter = expected as Record<string, unknown>;
    const value = actual instanceof Date ? actual.getTime() : actual;
    const bound = (key: string) => {
      const raw = filter[key];
      return raw instanceof Date ? raw.getTime() : raw;
    };
    if ('gt' in filter && !((value as number) > (bound('gt') as number))) return false;
    if ('gte' in filter && !((value as number) >= (bound('gte') as number))) return false;
    if ('lt' in filter && !((value as number) < (bound('lt') as number))) return false;
    if ('in' in filter && !(filter['in'] as unknown[]).includes(actual)) return false;
    if ('not' in filter && matchesValue(actual, filter['not'])) return false;
    return true;
  }
  return actual === expected;
}

function matches(row: Row, where: Where | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    if (expected === undefined) return true;
    // Compound unique keys such as `userId_deviceHash`.
    if (key.includes('_') && typeof expected === 'object' && expected !== null) {
      return matches(row, expected as Where);
    }
    return matchesValue(row[key], expected);
  });
}

function applyData(row: Row, data: Row): void {
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (typeof value === 'object' && value !== null && 'increment' in value) {
      row[key] = (row[key] as number) + (value as { increment: number }).increment;
    } else {
      row[key] = value;
    }
  }
  if ('updatedAt' in row) row['updatedAt'] = new Date();
}

export interface MemoryDb {
  rows: Record<Table, Row[]>;
  /** Puts the original delegates back. */
  restore(): void;
}

export function installMemoryDb(prisma: PrismaClient): MemoryDb {
  const rows = Object.fromEntries(TABLES.map((table) => [table, [] as Row[]])) as Record<
    Table,
    Row[]
  >;

  const withRelations = (row: Row, include?: Record<string, unknown>): Row => {
    if (!include?.['user']) return { ...row };
    const user = rows.user.find((candidate) => candidate['id'] === row['userId']);
    return { ...row, user: user ? { ...user } : null };
  };

  const sorted = (table: Table, orderBy?: Record<string, 'asc' | 'desc'>) => {
    const list = [...rows[table]];
    const [key, direction] = Object.entries(orderBy ?? {})[0] ?? [];
    if (key) {
      list.sort((a, b) => {
        const left = a[key] instanceof Date ? (a[key] as Date).getTime() : (a[key] as number);
        const right = b[key] instanceof Date ? (b[key] as Date).getTime() : (b[key] as number);
        return direction === 'desc' ? right - left : left - right;
      });
    }
    return list;
  };

  const delegate = (table: Table) => ({
    async findUnique(args: { where: Where; include?: Record<string, unknown> }) {
      const row = rows[table].find((candidate) => matches(candidate, args.where));
      return row ? withRelations(row, args.include) : null;
    },
    async findUniqueOrThrow(args: { where: Where }) {
      const row = rows[table].find((candidate) => matches(candidate, args.where));
      if (!row) throw new Error(`${table} not found`);
      return { ...row };
    },
    async findFirst(args: {
      where?: Where;
      include?: Record<string, unknown>;
      orderBy?: Record<string, 'asc' | 'desc'>;
    }) {
      const row = sorted(table, args.orderBy).find((candidate) => matches(candidate, args.where));
      return row ? withRelations(row, args.include) : null;
    },
    async findMany(args: { where?: Where; orderBy?: Record<string, 'asc' | 'desc'> } = {}) {
      return sorted(table, args.orderBy)
        .filter((candidate) => matches(candidate, args.where))
        .map((row) => ({ ...row }));
    },
    async create(args: { data: Row }) {
      const row: Row = { id: randomUUID(), ...DEFAULTS[table](), ...args.data };
      rows[table].push(row);
      return { ...row };
    },
    async update(args: { where: Where; data: Row }) {
      const row = rows[table].find((candidate) => matches(candidate, args.where));
      if (!row) throw new Error(`${table} not found`);
      applyData(row, args.data);
      return { ...row };
    },
    async updateMany(args: { where?: Where; data: Row }) {
      const hits = rows[table].filter((candidate) => matches(candidate, args.where));
      for (const row of hits) applyData(row, args.data);
      return { count: hits.length };
    },
    async upsert(args: { where: Where; create: Row; update: Row }) {
      const row = rows[table].find((candidate) => matches(candidate, args.where));
      if (row) {
        applyData(row, args.update);
        return { ...row };
      }
      const created: Row = { id: randomUUID(), ...DEFAULTS[table](), ...args.create };
      rows[table].push(created);
      return { ...created };
    },
    async delete(args: { where: Where }) {
      const index = rows[table].findIndex((candidate) => matches(candidate, args.where));
      if (index === -1) throw new Error(`${table} not found`);
      const [row] = rows[table].splice(index, 1);
      return { ...row };
    },
    async deleteMany(args: { where?: Where } = {}) {
      const before = rows[table].length;
      rows[table] = rows[table].filter((candidate) => !matches(candidate, args.where));
      return { count: before - rows[table].length };
    },
  });

  const client = prisma as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  for (const name of [...TABLES, '$transaction']) originals.set(name, client[name]);

  for (const table of TABLES) client[table] = delegate(table);
  client['$transaction'] = async (work: unknown) => {
    if (typeof work === 'function') return (work as (tx: unknown) => unknown)(client);
    return Promise.all(work as Promise<unknown>[]);
  };

  return {
    rows,
    restore() {
      for (const [name, value] of originals) client[name] = value;
    },
  };
}
