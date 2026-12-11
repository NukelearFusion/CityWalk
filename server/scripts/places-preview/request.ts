import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { serverRoot } from './database.js';
const [method = 'GET', path = '/api/v1/admin/places', body] = process.argv.slice(2);
if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method) || !path.startsWith('/api/v1/'))
  throw new Error('Use an API path and GET/POST/PUT/PATCH/DELETE');
const saved = JSON.parse(
  readFileSync(resolve(serverRoot, '.env.places-preview-token'), 'utf8'),
) as { token: string; port: number; expiresAt: string };
if (saved.port !== 4050 || Date.parse(saved.expiresAt) <= Date.now())
  throw new Error('Start/restart the preview server to obtain a fresh local token');
const response = await fetch(`http://127.0.0.1:4050${path}`, {
  method,
  redirect: 'error',
  headers: {
    Authorization: `Bearer ${saved.token}`,
    ...(body ? { 'Content-Type': 'application/json' } : {}),
  },
  body,
});
console.warn(`HTTP ${response.status}`);
console.warn(await response.text());
