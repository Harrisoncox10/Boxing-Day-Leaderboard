import { boxingDayRow, expect, Phone, test, Tv } from './fixtures';

const NEW_YEAR = ['Charlotte', 'Dean', 'Denise', 'Glenn', 'James', 'Jessica', 'Jodie', 'Liv', 'Terry', 'Tony'];
const BOXING_DAY = ['Charlotte', 'Dean', 'Denise', 'Glenn', 'Harvey', 'Jessica', 'Jodie', 'Tash', 'Terry', 'Tony'];

test('the usual addresses lead to New Year’s Eve, and unknown ones to a way back', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/new-years-eve$/);
  await expect(page).toHaveTitle('The New Year’s Eve Showdown');
  await page.goto('/host');
  await expect(page).toHaveURL(/\/new-years-eve\/host$/);
  expect((await page.goto('/easter'))?.status()).toBe(404);
  await page.getByRole('link', { name: 'Boxing Day' }).click();
  await expect(page).toHaveTitle('The Boxing Day Bout');
});

test('New Year’s Eve has James and Liv, not Harvey and Tash, everywhere', async ({ tv, phone }) => {
  expect((await tv.names()).sort()).toEqual(NEW_YEAR);
  await expect(tv.page.locator('.board img')).toHaveCount(10);
  await phone.start('Charades');
  await expect(phone.page.locator('.waiting li')).toHaveCount(10);
  expect((await phone.page.locator('.waiting li > button:first-child').allInnerTexts()).map((t) => t.trim()).sort()).toEqual(NEW_YEAR);
  await phone.page.getByRole('button', { name: 'Back' }).click();
  expect((await phone.table()).map((r) => r.split(' ')[0]).sort()).toEqual(NEW_YEAR);
  await phone.tab('TV & setup');
  expect((await phone.page.locator('.photos label').allInnerTexts()).map((t) => t.trim()).sort()).toEqual(NEW_YEAR);
});

test('Boxing Day is just as it finished, with its own people and look', async ({ page, db }) => {
  const before = await boxingDayRow(db);
  const tv = new Tv(page, 'boxing-day');
  await tv.open();
  expect((await tv.names()).sort()).toEqual(BOXING_DAY);
  await tv.expectTop(['Tony 16', 'Harvey 12', 'Tash 8', 'Dean 4', 'Jodie 1']);
  await expect(page.getByText('Final result')).toBeVisible();
  await expect(page.locator('.leader', { hasText: 'Boxing Day championTony' })).toBeVisible();
  await expect(page.locator('.clock')).toHaveCount(0);

  await page.getByRole('button', { name: 'Replay the finale' }).click();
  await expect(page.getByText('Boxing Day champion, 16 points')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Show the table' }).click();
  await expect(tv.stage()).toHaveCount(0);
  expect(await boxingDayRow(db)).toEqual(before);
});

test('Boxing Day’s remote can look but not touch', async ({ context, db }) => {
  const before = await boxingDayRow(db);
  const phone = new Phone(await context.newPage(), 'boxing-day');
  await phone.open();
  await expect(phone.page.getByText('its scores are locked')).toBeVisible();
  await expect(phone.page.getByRole('button', { name: 'Start round' })).toHaveCount(0);
  await phone.page.getByRole('button', { name: /Pass the Pigs/ }).click();
  await expect(phone.row('Tony')).toContainText('1st+5');
  await expect(phone.row('Glenn')).toContainText('DSQ');
  await expect(phone.page.getByRole('button')).toHaveText(['Back']);
  await phone.page.getByRole('button', { name: 'Back' }).click();
  expect((await phone.table()).slice(0, 3)).toEqual(['Tony 16', 'Harvey 12', 'Tash 8']);
  await expect(phone.page.getByLabel(/a point/)).toHaveCount(0);
  await phone.tab('TV & setup');
  await expect(phone.page.getByRole('button', { name: /Start again|Crown|Show the table/ })).toHaveCount(0);
  expect(await boxingDayRow(db)).toEqual(before);
});

test('nothing done on New Year’s Eve changes Boxing Day', async ({ phone, db }) => {
  const before = await boxingDayRow(db);
  await phone.start('Charades');
  await phone.place('Liv', 'James');
  await phone.save();
  await phone.tab('Table');
  await phone.page.getByLabel('Give Tony a point').click();
  await expect(phone.row('Tony')).toContainText('+1 by you');
  await phone.tab('TV & setup');
  await phone.page.getByLabel('More points for 1st').click();
  await phone.page.getByRole('button', { name: 'Start again from zero' }).click();
  await phone.toast('Clean slate.');
  expect((await phone.table()).every((r) => r.endsWith(' 0'))).toBe(true);
  expect(await boxingDayRow(db)).toEqual(before);
});

test('an event can be finished and opened again, and other phones notice', async ({ phone, context }) => {
  const other = new Phone(await context.newPage());
  await other.open();
  await phone.tab('TV & setup');
  await phone.page.getByRole('button', { name: 'Finish New Year’s Eve' }).click();
  await phone.toast('New Year’s Eve is finished and locked.');
  await expect(other.page.getByText('its scores are locked')).toBeVisible();
  await phone.page.getByRole('button', { name: 'Open New Year’s Eve again' }).click();
  await phone.toast('New Year’s Eve is open again.');
  await expect(other.page.getByRole('button', { name: 'Start round' })).toBeVisible();
});
