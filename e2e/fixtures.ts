import { test as base, expect, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { PIN, WORKER_HEADER, databaseFor } from './config';
import { reset } from './db';

/** The host's phone. */
export class Phone {
  constructor(
    readonly page: Page,
    readonly event = 'new-years-eve',
  ) {}

  async open() {
    await this.page.addInitScript((pin) => localStorage.setItem('bd:pin', pin), PIN);
    await this.page.goto(`/${this.event}/host`);
    await expect(this.page.getByRole('heading', { name: 'Rounds' })).toBeVisible();
  }
  tab = (name: 'Rounds' | 'Table' | 'TV & setup') => this.page.locator('.tabs').getByRole('button', { name, exact: true }).click();
  row = (name: string): Locator => this.page.locator('.entry li', { has: this.page.locator('.who', { hasText: new RegExp(`^${name}`) }) });
  toast = (text: string | RegExp) => expect(this.page.locator('.toast')).toHaveText(text);

  async start(name: string, scoring: 'Tap in order' | 'Highest wins' | 'Lowest wins' | 'Exact points' = 'Tap in order') {
    await this.tab('Rounds');
    await this.page.getByPlaceholder('What are you playing?').fill(name);
    await this.page.getByRole('button', { name: scoring }).click();
    await this.page.getByRole('button', { name: 'Start round' }).click();
    await expect(this.page.getByLabel('Game name')).toHaveValue(name);
  }
  async place(...names: string[]) {
    for (const name of names) await this.page.locator('.waiting').getByRole('button', { name, exact: true }).click();
  }
  async score(scores: Record<string, string>) {
    for (const [name, score] of Object.entries(scores)) await this.page.getByLabel(`${name}’s score`).fill(score);
  }
  async points(points: Record<string, string>) {
    for (const [name, n] of Object.entries(points)) await this.page.getByLabel(`${name}’s points`).fill(n);
  }
  async reveal() {
    await this.page.getByRole('button', { name: 'Reveal on TV' }).click();
    await this.toast('Look at the TV!');
  }
  async save() {
    await this.page.getByRole('button', { name: 'Just save' }).click();
    await this.toast('Saved.');
  }
  /** The table on the phone, as "Name total". */
  async table(): Promise<string[]> {
    await this.tab('Table');
    return this.page.locator('.entry li').evaluateAll((rows) => rows.map((r) => `${r.querySelector('.who')!.firstChild!.textContent} ${r.querySelector('.total')!.textContent}`));
  }
}

/** The leaderboard on the television. */
export class Tv {
  constructor(
    readonly page: Page,
    readonly event = 'new-years-eve',
  ) {}
  async open() {
    await this.page.goto(`/${this.event}`);
    await expect(this.page.locator('.board li')).toHaveCount(10);
  }
  names = () => this.page.locator('.board .name').allTextContents();
  /** The top of the table, as "Name total". */
  expectTop = (rows: string[], timeout = 15_000) =>
    expect
      .poll(
        () =>
          this.page
            .locator('.board li')
            .evaluateAll((all, n) => all.slice(0, n).map((r) => `${r.querySelector('.name')!.textContent} ${r.querySelector('.total')!.textContent}`), rows.length),
        { timeout },
      )
      .toEqual(rows);
  stage = () => this.page.locator('.stage');
}

export const test = base.extend<{ db: pg.Pool; phone: Phone; tv: Tv; errors: string[] }>({
  extraHTTPHeaders: async ({}, use, info) => use({ [WORKER_HEADER]: String(info.parallelIndex) }),
  db: [
    async ({}, use, info) => {
      const db = new pg.Pool({ connectionString: databaseFor(info.parallelIndex).href });
      await reset(db);
      await use(db);
      await db.end();
    },
    { auto: true },
  ],
  // Any crash on any screen fails the test.
  errors: [
    async ({ context }, use) => {
      const errors: string[] = [];
      context.on('weberror', (e) => errors.push(e.error().message));
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
  phone: async ({ context, db: _ }, use) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    page.on('dialog', (d) => d.accept());
    const phone = new Phone(page);
    await phone.open();
    await use(phone);
  },
  tv: async ({ context, db: _ }, use) => {
    const page = await context.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const tv = new Tv(page);
    await tv.open();
    await use(tv);
  },
});

export { expect };

export const boxingDayRow = async (db: pg.Pool) => (await db.query("select * from boxing_day.state where slug = 'boxing-day'")).rows[0];
