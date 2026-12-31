// A small Supabase: Postgres, its data API (PostgREST), and a gateway with
// Supabase's addresses. There is no Realtime server, so the app falls back to
// checking every few seconds, which is what it does when Realtime drops out.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import pg from 'pg';
import { API_PORT, DATABASE_URL, POSTGREST_PORT, PUBLISHABLE_KEY, WORKERS, WORKER_HEADER, databaseFor } from './config.ts';
import { ROLES, SETUP, buildAsProduction, freshDatabase } from './db.ts';

const VERSION = 'v12.2.3';
const SHA256 = '9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c';

async function postgrest(): Promise<string> {
  if (process.env.POSTGREST_BIN) return process.env.POSTGREST_BIN;
  const dir = join(import.meta.dirname, '.cache');
  const bin = join(dir, 'postgrest');
  if (existsSync(bin)) return bin;
  if (process.platform !== 'linux' || process.arch !== 'x64') throw new Error('Install PostgREST (brew install postgrest) and set POSTGREST_BIN to it.');
  const archive = `postgrest-${VERSION}-linux-static-x64.tar.xz`;
  const answer = await fetch(`https://github.com/PostgREST/postgrest/releases/download/${VERSION}/${archive}`);
  if (!answer.ok) throw new Error(`PostgREST download failed: ${answer.status}`);
  const data = Buffer.from(await answer.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== SHA256) throw new Error('PostgREST download is not the expected file.');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, archive), data);
  execFileSync('tar', ['xf', archive], { cwd: dir });
  return bin;
}

const bin = await postgrest();
const admin = new pg.Client(DATABASE_URL);
await admin.connect();
await admin.query(ROLES);
const apis: ChildProcess[] = [];
for (let worker = 0; worker < WORKERS; worker++) {
  const url = databaseFor(worker);
  const db = await freshDatabase(admin, url);
  await buildAsProduction(db);
  await db.query(SETUP);
  await db.end();
  url.username = url.password = 'authenticator';
  apis.push(
    spawn(bin, [], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...process.env,
        PGRST_DB_URI: url.href,
        PGRST_DB_SCHEMAS: 'public,boxing_day',
        PGRST_DB_ANON_ROLE: 'anon',
        PGRST_DB_POOL: '5',
        PGRST_SERVER_PORT: String(POSTGREST_PORT + worker),
        PGRST_LOG_LEVEL: 'crit',
      },
    }),
  );
}
await admin.end();
const stop = (code: number) => {
  for (const api of apis) api.removeAllListeners('exit').kill();
  process.exit(code);
};
for (const api of apis) api.on('exit', () => stop(1));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => stop(0));

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
http
  .createServer((req, res) => {
    if (req.method === 'OPTIONS') return void res.writeHead(204, { ...cors, 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*' }).end();
    if (!req.url?.startsWith('/rest/v1/')) return void res.writeHead(404, cors).end();
    // As Supabase does: the publishable key means anon, and isn't a JWT to pass on.
    if (req.headers.apikey !== PUBLISHABLE_KEY) return void res.writeHead(401, cors).end();
    const { authorization: _, host: __, [WORKER_HEADER]: worker = '0', ...headers } = req.headers;
    const upstream = http.request({ port: POSTGREST_PORT + Number(worker), path: req.url.slice('/rest/v1'.length), method: req.method, headers }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, { ...answer.headers, ...cors });
      answer.pipe(res);
    });
    upstream.on('error', () => res.writeHead(502, cors).end());
    req.pipe(upstream);
  })
  .listen(API_PORT);
