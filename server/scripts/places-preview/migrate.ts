import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { connectPreviewDatabase, serverRoot } from './database.js';
const { prisma, url } = connectPreviewDatabase();
await prisma.$disconnect();
const result = spawnSync(
  process.execPath,
  [
    resolve(serverRoot, 'node_modules/prisma/build/index.js'),
    'migrate',
    'deploy',
    '--schema',
    'apps/api/prisma/places-preview/schema.prisma',
  ],
  {
    cwd: serverRoot,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  },
);
process.exitCode = result.status ?? 1;
