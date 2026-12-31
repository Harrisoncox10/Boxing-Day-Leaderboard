// Nothing cut off, nothing spilling out, nothing unreadable.

import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, Phone, test, Tv } from './fixtures';

// Axe is typed against a slightly different Playwright.
const axe = (page: Page) => new AxeBuilder({ page: page as never });

const SCREENS = { 'MacBook Air': [1440, 900], 'full HD TV': [1920, 1080], '4K TV': [3840, 2160], 'old projector': [1024, 768] } as const;
const PHONES = { 'small iPhone': [320, 568], 'big iPhone': [430, 932] } as const;

for (const event of ['new-years-eve', 'boxing-day']) {
  for (const [name, [width, height]] of Object.entries(SCREENS)) {
    test(`${event} fits a ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await new Tv(page, event).open();
      const spills = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.tv-head h1, .tv-head p, .leader, .leader h2, .last-round, .board, .board li, .board .total, .board .name')]
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || (el.matches('.name, h1') && el.scrollWidth > el.clientWidth + 1);
            })
            .map((el) => el.className || el.tagName),
        );
      // Once everything has slid into place.
      await expect.poll(spills).toEqual([]);
      // The title, clock and ticket share a line without touching.
      const [title, ...rest] = await page.locator('.tv-head > *').evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().left, e.getBoundingClientRect().right]));
      let edge = title[1];
      for (const [left, right] of rest) {
        expect(left).toBeGreaterThan(edge);
        edge = right;
      }
    });
  }

  test(`${event}’s phone screens fit and are accessible`, async ({ context }) => {
    const page = await context.newPage();
    const phone = new Phone(page, event);
    await phone.open();
    for (const [name, [width, height]] of Object.entries(PHONES)) {
      await page.setViewportSize({ width, height });
      for (const tab of ['Rounds', 'Table', 'TV & setup'] as const) {
        await phone.tab(tab);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${tab} on a ${name}`).toBeLessThanOrEqual(0);
        const { violations } = await axe(page).analyze();
        expect(
          violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`),
          `${tab} on a ${name}`,
        ).toEqual([]);
      }
    }
  });
}

test('the round screen fits a small phone and is accessible', async ({ phone }) => {
  await phone.page.setViewportSize({ width: 320, height: 568 });
  await phone.start('Quiz');
  await phone.place('Liv', 'Charlotte');
  for (const mode of ['Tap in order', 'Highest wins', 'Exact points']) {
    await phone.page.getByRole('button', { name: mode }).click();
    expect(await phone.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const { violations } = await axe(phone.page).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  }
});

test('big scores stay inside the board', async ({ page, db }) => {
  const scores = { charlotte: '1250', terry: '999.5', glenn: '1249', liv: '12', james: '1000' };
  const game = { id: 'big', name: 'Pinball', mode: 'exact', status: 'done', order: [], ties: [], scores, dsq: [] };
  const league = { games: [game], points: [5, 4, 3, 2, 1], bonus: { charlotte: 1000 }, tv: { scene: 'board', nonce: 0 } };
  await db.query("update boxing_day.state set data = $1, version = 1 where slug = 'new-years-eve'", [league]);
  for (const [width, height] of Object.values(SCREENS)) {
    await page.setViewportSize({ width, height });
    const tv = new Tv(page);
    await tv.open();
    await tv.expectTop(['Charlotte 2250', 'Glenn 1249', 'James 1000', 'Terry 999.5', 'Liv 12']);
    // The ribbons take a moment to grow.
    await page.waitForTimeout(2500);
    const over = await page.evaluate(() => {
      const edge = document.querySelector('.board')!.getBoundingClientRect().right;
      return [...document.querySelectorAll('.board .total, .board .gained')].filter((el) => el.getBoundingClientRect().right > edge - 4).map((el) => el.textContent);
    });
    expect(over, `${width} wide`).toEqual([]);
  }
});
