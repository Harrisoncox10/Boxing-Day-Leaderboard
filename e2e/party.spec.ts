import { expect, Phone, test, Tv } from './fixtures';

test('a whole round: start it, tap the order, reveal it on the TV', async ({ phone, tv }) => {
  await expect(tv.page.getByText('Who’s taking the glitterball?')).toBeVisible();
  await phone.start('Pass the Pigs');
  await expect(tv.page.locator('.ticket')).toHaveText('Round 1 Pass the Pigs');
  expect(await tv.page.locator('.ticket').evaluate((t) => t.scrollWidth - t.clientWidth), 'the round’s name is cut short').toBeLessThanOrEqual(0);

  await phone.place('Liv', 'James', 'Terry', 'Dean', 'Jodie', 'Glenn');
  await phone.row('Terry').getByRole('button', { name: 'Tie' }).click();
  await phone.page.getByLabel('DSQ Tony').click();
  await expect(phone.row('Terry')).toContainText('2nd+4');
  await expect(phone.row('Dean')).toContainText('4th+2');
  // Nothing gives it away before the reveal.
  await tv.expectTop(['Charlotte 0']);

  await phone.reveal();
  await expect(tv.stage().getByRole('heading', { name: 'Pass the Pigs' })).toBeVisible();
  await expect(tv.stage().locator('.is-dsq')).toHaveText('DSQ');
  await expect(tv.stage().locator('h3')).toHaveText(['Jodie', 'Dean', 'James', 'Terry', 'Liv'], { timeout: 20_000 });
  await expect(tv.stage().locator('.stair.is-first')).toContainText('1st+5');
  // The table waits for the reveal to finish.
  await tv.expectTop(['Charlotte 0'], 1000);
  await expect(tv.stage()).toHaveCount(0, { timeout: 15_000 });
  await tv.expectTop(['Liv 5', 'Terry 4', 'James 4', 'Dean 2', 'Jodie 1', 'Charlotte 0']);
  await expect(tv.page.locator('.leader')).toContainText('Holding the glitterballLiv');

  await tv.page.reload();
  await tv.expectTop(['Liv 5']);
  await expect(tv.stage()).toHaveCount(0);
});

test('typed scores: highest, lowest, times, ties, minus and nonsense', async ({ phone, tv }) => {
  await phone.start('Darts', 'Highest wins');
  await phone.score({ Liv: '60', James: '101', Tony: '60', Dean: 'lots' });
  await expect(phone.page.getByLabel('Dean’s score')).toHaveAttribute('aria-invalid', 'true');
  await expect(phone.row('Liv')).toContainText('2nd+4');
  await expect(phone.row('Tony')).toContainText('2nd+4');
  await phone.page.getByLabel('Terry’s score').fill('5');
  await phone.page.getByRole('button', { name: '+ / −' }).click();
  await expect(phone.page.getByLabel('Terry’s score')).toHaveValue('-5');
  await phone.save();
  await tv.expectTop(['James 5', 'Tony 4', 'Liv 4', 'Terry 2', 'Charlotte 0']);

  await phone.start('Fastest pint', 'Lowest wins');
  await phone.score({ Liv: '1:02.5', James: '59', Jodie: '1:10' });
  await phone.page.getByLabel('DSQ James').click();
  await phone.save();
  await tv.expectTop(['Liv 9', 'James 5', 'Jodie 4', 'Tony 4', 'Terry 2']);
});

test('exact points: everyone gets just what the host types', async ({ phone, tv }) => {
  await phone.start('Quiz');
  await phone.place('James', 'Liv');
  await phone.save();

  await phone.start('Bowling', 'Exact points');
  // Points per place mean nothing here.
  await expect(phone.page.getByRole('button', { name: /^Points/ })).toHaveCount(0);
  await phone.points({ Charlotte: '3', Terry: '1', Glenn: '12', Dean: '8', Jodie: '6', Jessica: '20', Denise: '7', Tony: '0', James: '1:30', Liv: '8' });
  await expect(phone.page.getByLabel('James’s points')).toHaveAttribute('aria-invalid', 'true');
  await phone.points({ James: '-2' });
  await expect(phone.row('Jessica')).toContainText('1st+20');
  await expect(phone.row('Liv')).toContainText('3rd+8');
  await phone.page.getByLabel('DSQ Glenn').click();
  await phone.reveal();

  // All seven scorers get a step, not only five, and nobody falls off the screen.
  await expect(tv.stage().locator('h3')).toHaveText(['Terry', 'Charlotte', 'Jodie', 'Denise', 'Dean', 'Liv', 'Jessica'], { timeout: 25_000 });
  await expect(tv.stage().locator('.stair.is-first')).toContainText('1st+20');
  await expect(tv.stage().locator('.also')).toContainText('DSQ');
  await phone.tab('TV & setup');
  await phone.page.getByRole('button', { name: 'Show the table' }).click();
  await tv.expectTop(['Jessica 20', 'Liv 12', 'Dean 8', 'Denise 7', 'Jodie 6', 'James 3', 'Charlotte 3', 'Terry 1', 'Glenn 0', 'Tony 0']);

  // Changing the usual points moves the quiz only.
  await phone.page.getByLabel('More points for 2nd').click();
  await tv.expectTop(['Jessica 20', 'Liv 13', 'Dean 8']);
});

test('one round can have its own points without touching the others', async ({ phone, tv }) => {
  await phone.start('Quiz');
  await phone.place('James', 'Liv');
  await phone.save();
  await phone.start('Final');
  await phone.page.getByRole('button', { name: /^Points/ }).click();
  for (let i = 0; i < 5; i++) await phone.page.getByLabel('More points for 1st').click();
  await expect(phone.page.getByText('10, 4, 3, 2, 1')).toBeVisible();
  await phone.place('Liv', 'James');
  await phone.save();
  await tv.expectTop(['Liv 14', 'James 9']);

  // The usual points still re-score the others.
  await phone.tab('TV & setup');
  await phone.page.getByLabel('More points for 1st').click();
  await tv.expectTop(['Liv 14', 'James 10']);
  await phone.tab('Rounds');
  await phone.page.getByRole('button', { name: /Final/ }).click();
  await phone.page.getByRole('button', { name: /^Points/ }).click();
  await phone.page.getByRole('button', { name: /Back to the usual/ }).click();
  await phone.save();
  await tv.expectTop(['James 10', 'Liv 10']);
});

test('quick taps on + all count, and − stops at zero', async ({ phone, tv, db }) => {
  await phone.tab('Table');
  await phone.page.getByLabel('Give Liv a point').evaluate((b: HTMLButtonElement) => {
    for (let i = 0; i < 12; i++) b.click();
  });
  await tv.expectTop(['Liv 12']);
  await phone.page.getByLabel('Take a point from Liv').click();
  await expect(phone.row('Liv')).toContainText('+11 by you');
  await expect(phone.page.getByLabel('Take a point from James')).toBeDisabled();
  expect((await db.query("select data->'bonus' as b from boxing_day.state where slug = 'new-years-eve'")).rows[0].b).toEqual({ liv: 11 });
});

test('two phones at once don’t undo each other', async ({ phone, context, tv }) => {
  const second = new Phone(await context.newPage());
  await second.open();
  await Promise.all([phone.tab('Table'), second.tab('Table')]);
  const tap = (p: Phone, name: string) =>
    p.page.getByLabel(`Give ${name} a point`).evaluate((b: HTMLButtonElement) => {
      for (let i = 0; i < 5; i++) b.click();
    });
  await Promise.all([tap(phone, 'Liv'), tap(second, 'James')]);
  await tv.expectTop(['James 5', 'Liv 5']);
});

test('finished rounds can be corrected, and deleted', async ({ phone, tv }) => {
  await phone.start('Quiz');
  await phone.place('James', 'Liv');
  await phone.save();
  await phone.page.getByRole('button', { name: /Quiz.*Won by James/ }).click();
  await phone.page.getByLabel('Take James out').click();
  await phone.save();
  await tv.expectTop(['Liv 5', 'Charlotte 0']);
  await phone.page.getByRole('button', { name: /Quiz.*Won by Liv/ }).click();
  await phone.page.getByRole('button', { name: 'Delete this round' }).click();
  await expect(phone.page.locator('.rounds li')).toHaveCount(0);
  await tv.expectTop(['Charlotte 0', 'Terry 0']);
});

test('half-entered results survive the phone being refreshed', async ({ phone }) => {
  await phone.start('Quiz', 'Highest wins');
  await phone.score({ Liv: '7' });
  await phone.page.reload();
  await phone.page.getByRole('button', { name: /Quiz/ }).click();
  await expect(phone.page.getByLabel('Liv’s score')).toHaveValue('7');
});

test('crowning the champion, alone and shared', async ({ phone, tv }) => {
  await phone.start('Quiz');
  await phone.place('Liv', 'James', 'Tony');
  await phone.save();
  await phone.tab('TV & setup');
  await phone.page.getByRole('button', { name: 'Crown the champion' }).click();
  await expect(tv.page.getByText('And your champion is…')).toBeVisible();
  await expect(tv.page.locator('.champ-in')).toContainText('LivNew Year’s Eve champion, 5 points', { timeout: 15_000 });
  await expect(tv.page.locator('.runner')).toContainText(['Tony3rd, 3 points', 'James2nd, 4 points']);
  await phone.page.getByRole('button', { name: 'Show the table' }).click();
  await expect(tv.stage()).toHaveCount(0);

  await phone.tab('Table');
  await phone.page.getByLabel('Give James a point').click();
  await expect(phone.row('James')).toContainText('+1 by you');
  await phone.tab('TV & setup');
  await phone.page.getByRole('button', { name: 'Crown the champion' }).click();
  await expect(tv.page.locator('.champ-in')).toContainText('Liv & JamesJoint New Year’s Eve champions, 5 points', { timeout: 20_000 });
});

test('a new photo from the phone reaches the TV', async ({ phone, tv }) => {
  const photo = tv.page.locator('.board li', { hasText: 'Liv' }).locator('img');
  const before = await photo.getAttribute('src');
  await phone.tab('TV & setup');
  await phone.page.locator('.photos label', { hasText: 'Liv' }).locator('input').setInputFiles('e2e/fixtures/wide.svg');
  await phone.toast('New photo for Liv.');
  await expect(photo).toHaveAttribute('src', /^data:image\/jpeg/);
  expect(await photo.getAttribute('src')).not.toBe(before);
  await phone.page.locator('.photos label', { hasText: 'James' }).locator('input').setInputFiles('package.json');
  await phone.toast('That photo couldn’t be opened. Try another.');
});

test('losing the connection is survivable on both screens', async ({ phone, tv, context }) => {
  await phone.start('Quiz');
  await phone.place('Liv');
  await context.route('**/rest/v1/**', (r) => r.abort());
  await phone.page.getByRole('button', { name: 'Reveal on TV' }).click();
  await phone.toast(/didn’t save/);
  await expect(phone.row('Liv')).toContainText('1st');
  // The database client quietly retries for a few seconds first.
  await expect(tv.page.getByText('Reconnecting…')).toBeVisible({ timeout: 25_000 });
  await tv.expectTop(['Charlotte 0']);
  await context.unroute('**/rest/v1/**');
  await phone.save();
  await tv.expectTop(['Liv 5']);
  await expect(tv.page.getByText('Reconnecting…')).toHaveCount(0);
});

test('a database that hasn’t had its update says so', async ({ page }) => {
  await page.route('**/rest/v1/state**', (r) =>
    r.fulfill({ status: 406, json: { code: 'PGRST106', message: 'The schema must be one of the following: public' }, headers: { 'access-control-allow-origin': '*' } }),
  );
  await page.goto('/new-years-eve');
  await expect(page.getByRole('status')).toContainText('Run supabase/setup.sql');
});

test('ringing in the start turns on sound and full screen', async ({ tv }) => {
  await tv.page.getByRole('button', { name: /Start the party/ }).click();
  await expect(tv.page.getByRole('button', { name: /Start the party/ })).toHaveCount(0);
  await expect.poll(() => tv.page.evaluate(() => !!document.fullscreenElement)).toBe(true);
});

test.describe('midnight', () => {
  const at = async (page: Tv['page'], time: string) => {
    await page.clock.install({ time: new Date(time) });
    const tv = new Tv(page);
    await tv.open();
    return tv;
  };

  test('the last ten seconds take over the TV, then it’s Happy New Year', async ({ page }) => {
    const tv = await at(page, '2026-12-31T23:59:46Z');
    await expect(page.getByRole('timer')).toHaveText(/^0:1\d to midnight$/);
    await expect(tv.stage()).toHaveCount(0);
    const count = page.locator('.midnight-count');
    for (const n of ['3', '2', '1']) await expect(count).toHaveText(n, { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Happy New Year 2027' })).toBeVisible();
  });

  test('then the table comes back', async ({ page }) => {
    const tv = await at(page, '2027-01-01T00:00:20Z');
    await expect(page.getByRole('heading', { name: 'Happy New Year 2027' })).toBeVisible();
    await expect(tv.stage()).toHaveCount(0);
    await expect(page.locator('.clock')).toHaveText('Happy 2027!');
  });

  test('hours show as hours, and there’s no clock days ahead', async ({ page, context }) => {
    await at(page, '2026-12-31T18:59:58Z');
    await expect(page.getByRole('timer')).toHaveText(/^(5:00:0\d|4:59:5\d) to midnight$/);
    const early = await context.newPage();
    await at(early, '2026-12-29T12:00:00Z');
    await expect(early.locator('.clock')).toHaveCount(0);
  });
});
