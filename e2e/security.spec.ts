import { API_PORT, PIN, PUBLISHABLE_KEY } from './config';
import { BOXING_DAY } from './db';
import { boxingDayRow, expect, test } from './fixtures';

const api = `http://localhost:${API_PORT}/rest/v1`;
const headers = { apikey: PUBLISHABLE_KEY, 'accept-profile': 'boxing_day', 'content-profile': 'boxing_day' };

test('the public key can read scores but not the PIN, and can’t write to any table', async ({ request, db }) => {
  expect((await request.get(`${api}/state?select=slug`, { headers })).status()).toBe(200);
  expect((await request.get(`${api}/host?select=pin`, { headers })).status()).toBe(401);
  for (const [table, body] of [
    ['state', { data: {} }],
    ['photos', { image: 'x' }],
    ['host', { pin: '1' }],
  ] as const) {
    expect((await request.patch(`${api}/${table}?id=eq.1`, { headers, data: body })).ok(), table).toBe(false);
    expect((await request.post(`${api}/${table}`, { headers, data: body })).ok(), table).toBe(false);
    expect((await request.delete(`${api}/${table}?id=eq.1`, { headers })).ok(), table).toBe(false);
  }
  expect((await boxingDayRow(db)).data).toEqual(BOXING_DAY);
});

test('every change needs the PIN', async ({ request, db }) => {
  const call = async (fn: string, data: object) => (await request.post(`${api}/rpc/${fn}`, { headers, data })).json();
  expect(await call('save_state', { p_pin: '000000', p_version: 0, p_data: {}, p_event: 'new-years-eve' })).toEqual({ error: 'pin' });
  expect(await call('save_photo', { p_pin: '000000', p_player: 'liv', p_image: 'data:image/png;base64,AAAA' })).toEqual({ error: 'pin' });
  expect(await call('set_closed', { p_pin: '000000', p_event: 'boxing-day', p_closed: false })).toEqual({ error: 'pin' });
  expect(await call('save_state', { p_pin: PIN, p_version: 0, p_data: {}, p_event: 'nope' })).toEqual({ error: 'event' });
  expect(await call('save_state', { p_pin: PIN, p_version: 0, p_data: [], p_event: 'new-years-eve' })).toEqual({ error: 'data' });
  expect((await boxingDayRow(db)).closed).toBe(true);
});

test('twenty wrong PINs lock the remote for a minute, then the right one works', async ({ page, request, db }) => {
  for (let i = 0; i < 20; i++) await request.post(`${api}/rpc/check_pin`, { headers, data: { p_pin: 'x' } });
  await page.goto('/new-years-eve/host');
  await page.getByLabel('Host’s PIN').fill(PIN);
  await page.getByRole('button', { name: 'Join the party' }).click();
  await expect(page.getByText('Too many wrong PINs. Try again in a minute.')).toBeVisible();
  await db.query("update boxing_day.host set locked_until = now() - interval '1 second'");
  await page.getByRole('button', { name: 'Join the party' }).click();
  await expect(page.getByRole('heading', { name: 'Rounds' })).toBeVisible();
});

test('a wrong PIN is refused and the right one is remembered', async ({ page }) => {
  await page.goto('/new-years-eve/host');
  await page.getByLabel('Host’s PIN').fill('111111');
  await page.getByRole('button', { name: 'Join the party' }).click();
  await expect(page.getByText('That PIN isn’t right.')).toBeVisible();
  await page.getByLabel('Host’s PIN').fill(PIN);
  await page.getByRole('button', { name: 'Join the party' }).click();
  await expect(page.getByRole('heading', { name: 'Rounds' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Rounds' })).toBeVisible();
});

test('if the PIN changes, the phone asks for it again and nothing is saved', async ({ phone, db }) => {
  await db.query("update boxing_day.host set pin = '999999'");
  try {
    await phone.tab('Table');
    await phone.page.getByLabel('Give Liv a point').click();
    await expect(phone.page.getByLabel('Host’s PIN')).toBeVisible();
    expect((await db.query("select version from boxing_day.state where slug = 'new-years-eve'")).rows[0].version).toBe(0);
  } finally {
    await db.query('update boxing_day.host set pin = $1', [PIN]);
  }
});
