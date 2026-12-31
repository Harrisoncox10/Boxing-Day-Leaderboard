// The test database: made the way production was. It gets the Boxing Day
// version of the setup, a finished Boxing Day, then today's setup on top.

import { readFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import pg from 'pg';
import { PEOPLE, personById } from '../lib/events.ts';
import { DATABASE_URL, PIN } from './config.ts';

if (!['localhost', '127.0.0.1'].includes(new URL(DATABASE_URL).hostname)) {
  throw new Error('The end-to-end tests wipe the boxing_day schema, so they only run on a local server.');
}

const sql = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
export const SETUP_V1 = sql('./fixtures/setup-v1.sql');
export const SETUP = sql('../supabase/setup.sql');

export const ROLES = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator login noinherit password 'authenticator'; end if;
  grant anon, authenticated, service_role to authenticator;
end $$;`;

/** A new, empty database on the test server. */
export async function freshDatabase(admin: pg.Client, url: URL) {
  const name = url.pathname.slice(1);
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  const db = new pg.Client(url.href);
  await db.connect();
  return db;
}

/** A plain square in somebody's colour. Real photos never go in this repository. */
export function fakePhoto(id: string): string {
  const size = 40;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(personById[id].colour.slice(i, i + 2), 16));
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([r, g, b]))]);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.from([0, 0, 0, size, 0, 0, 0, size, 8, 2, 0, 0, 0]);
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(size).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const round = (id: string, name: string, order: string[], more = {}) => ({ id, name, mode: 'order', status: 'done', order, ties: [], scores: {}, dsq: [], ...more });

/** Boxing Day as that night's app saved it. Tony 16, Harvey 12, Tash 8. */
export const BOXING_DAY = {
  games: [
    round('bd1', 'Pass the Pigs', ['tony', 'harvey', 'tash', 'dean', 'jodie'], { dsq: ['glenn'] }),
    { ...round('bd2', 'Darts', []), mode: 'high', scores: { harvey: '60', tony: '45', tash: '101' } },
    round('bd3', 'Charades', ['tony', 'harvey'], { points: [8, 4, 3, 2, 1] }),
  ],
  points: [5, 4, 3, 2, 1],
  bonus: { dean: 2 },
  tv: { scene: 'champion', nonce: 1798315999000 },
};
export const BOXING_DAY_VERSION = 37;

export async function buildAsProduction(db: pg.ClientBase) {
  await db.query('drop schema if exists boxing_day cascade');
  await db.query('drop publication if exists supabase_realtime');
  await db.query('create publication supabase_realtime');
  await db.query(SETUP_V1);
  await db.query('update boxing_day.host set pin = $1', [PIN]);
  await db.query('update boxing_day.state set data = $1, version = $2, photos_version = 1', [BOXING_DAY, BOXING_DAY_VERSION]);
  for (const id of PEOPLE.map((p) => p.id).filter((id) => id !== 'james' && id !== 'liv')) {
    await db.query('insert into boxing_day.photos values ($1, $2)', [id, fakePhoto(id)]);
  }
}

/** Puts both events back to how the tests start. */
export async function reset(db: pg.Pool) {
  await db.query('update boxing_day.host set fails = 0, locked_until = $1', ['-infinity']);
  await db.query("update boxing_day.state set data = null, version = 0, closed = false where slug = 'new-years-eve'");
  await db.query("update boxing_day.state set data = $1, version = $2, closed = true where slug = 'boxing-day'", [BOXING_DAY, BOXING_DAY_VERSION]);
  await db.query('delete from boxing_day.photos');
  for (const p of PEOPLE) await db.query('insert into boxing_day.photos values ($1, $2)', [p.id, fakePhoto(p.id)]);
}
