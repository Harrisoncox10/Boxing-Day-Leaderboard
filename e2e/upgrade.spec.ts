// Running today's setup.sql on the live database must not cost Boxing Day anything.

import { expect, test } from '@playwright/test';
import pg from 'pg';
import { DATABASE_URL, PIN } from './config';
import { BOXING_DAY, BOXING_DAY_VERSION, SETUP, buildAsProduction, freshDatabase } from './db';

let admin: pg.Client;
let db: pg.Client;
const url = new URL(DATABASE_URL);

test.beforeEach(async ({}, info) => {
  url.pathname = `/upgrade_test_${info.parallelIndex}`;
  admin = new pg.Client(DATABASE_URL);
  await admin.connect();
  db = await freshDatabase(admin, url);
});
test.afterEach(async () => {
  await db.end();
  await admin.query(`drop database if exists ${url.pathname.slice(1)} with (force)`);
  await admin.end();
});

const boxingDay = async () => (await db.query('select version, photos_version, data, updated_at from boxing_day.state where id = 1')).rows[0];
const photos = async () => (await db.query('select * from boxing_day.photos order by player')).rows;
const as = async (role: string, sql: string, values: unknown[] = []) => {
  await db.query(`set role ${role}`);
  try {
    return (await db.query(sql, values)).rows[0];
  } finally {
    await db.query('reset role');
  }
};

test('the upgrade keeps Boxing Day’s scores, photos and PIN, and locks it', async () => {
  await buildAsProduction(db);
  const before = { row: await boxingDay(), photos: await photos() };
  await db.query(SETUP);

  expect(await boxingDay()).toEqual(before.row);
  expect(before.row.data).toEqual(BOXING_DAY);
  expect(await photos()).toEqual(before.photos);
  expect((await db.query('select pin from boxing_day.host')).rows).toEqual([{ pin: PIN }]);
  expect((await db.query('select id, slug, closed, version, data from boxing_day.state where id <> 1')).rows).toEqual([
    { id: 2, slug: 'new-years-eve', closed: false, version: 0, data: null },
  ]);
  expect((await db.query('select closed from boxing_day.state where id = 1')).rows[0].closed).toBe(true);
});

test('running it again changes nothing, even after Boxing Day is opened again', async () => {
  await buildAsProduction(db);
  await db.query(SETUP);
  await db.query('select boxing_day.set_closed($1, $2, false)', [PIN, 'boxing-day']);
  await db.query('select boxing_day.save_state($1, 0, $2, $3)', [PIN, { games: [] }, 'new-years-eve']);
  const all = async () => (await db.query('select * from boxing_day.state order by id')).rows;
  const before = await all();
  await db.query(SETUP);
  expect(await all()).toEqual(before);
});

test('it also sets up an empty project, with a random six-digit PIN', async () => {
  await buildAsProduction(db);
  await db.query('drop schema boxing_day cascade');
  await db.query(SETUP);
  expect((await db.query('select slug from boxing_day.state order by id')).rows.map((r) => r.slug)).toEqual(['boxing-day', 'new-years-eve']);
  expect((await db.query('select pin from boxing_day.host')).rows[0].pin).toMatch(/^\d{6}$/);
});

test('between the SQL and the deploy, the Boxing Day app can still read and save', async () => {
  await buildAsProduction(db);
  await db.query(SETUP);
  // Exactly the calls the old app makes: by id, and naming no event.
  expect((await as('anon', 'select version, photos_version, data from boxing_day.state where id = 1')).version).toBe(BOXING_DAY_VERSION);
  const save = 'select boxing_day.save_state(p_pin => $1, p_version => $2, p_data => $3) as r';
  expect((await as('anon', save, [PIN, BOXING_DAY_VERSION, BOXING_DAY])).r).toEqual({ error: 'closed' });
  await db.query('select boxing_day.set_closed($1, $2, false)', [PIN, 'boxing-day']);
  expect((await as('anon', save, [PIN, BOXING_DAY_VERSION + 1, BOXING_DAY])).r).toEqual({ version: BOXING_DAY_VERSION + 2 });
});

test('a setup that fails part way leaves everything as it was', async () => {
  await buildAsProduction(db);
  const before = await boxingDay();
  await expect(db.query(SETUP.replace('\ncommit;', '\nselect 1/0;\ncommit;'))).rejects.toThrow('division by zero');
  await db.query('rollback');
  expect(await boxingDay()).toEqual(before);
  expect((await db.query("select 1 from information_schema.columns where table_schema = 'boxing_day' and column_name = 'slug'")).rows).toEqual([]);
});
