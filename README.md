# Party leaderboards

Family games leaderboards. The TV shows the table, the phone runs it. Each event has its own people, look and scores, and never touches another's.

| Event | TV | Phone remote |
| --- | --- | --- |
| New Year's Eve | `/new-years-eve` | `/new-years-eve/host` |
| Boxing Day (finished) | `/boxing-day` | `/boxing-day/host` |

`/` and `/host` go to the current event. Click the button in the corner of the TV once for full screen and sound. The remotes share one PIN.

## How it scores

- 1st to 5th get 5, 4, 3, 2 and 1 points. Change these for every round on the phone under TV & setup, or for a single round on that round's screen.
- Each round is tapped in finishing order, or scored by highest or lowest number (or time).
- Or pick **Exact points** and type what each person gets. Points per place don't apply to that round.
- Level players share the place and its points, and the next place is skipped.
- The host can add or take points by hand on the phone's Table tab.
- Disqualified players score nothing, and everyone below moves up.

The rules are in `lib/game.ts`.

## Events

People and events are listed in `lib/events.ts`. To add an event:

1. Add it to `EVENTS`, add anyone new to `PEOPLE`, and point `CURRENT_EVENT` at it.
2. Add its icon at `public/icons/<slug>.svg`.
3. Give it a row, in the SQL editor: `insert into boxing_day.state (id, slug) values (3, '<slug>');`

Finish an event from the phone, under TV & setup, to lock its scores. It can be opened again from the same place.

An event with a `countdown` shows a clock, and takes over the TV for the last ten seconds. It goes by the clock of the computer showing the TV page.

## Setup

It uses its own `boxing_day` schema, named after the first event, so it can share a Supabase project with other apps.

1. Run `supabase/setup.sql` in the SQL editor. The result shows the phone's PIN. It's safe to run again: it keeps all scores and photos.
2. The first time only, in Project Settings → Data API, add `boxing_day` to the **end** of Exposed schemas. `public` must stay first.
3. In Vercel, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, then redeploy. Never use the secret or service role key.

Without those variables it runs as a demo that stays in one browser.

Player photos live in the database, not in this public repository. Add or change them from the phone.

```bash
npm install
npm run dev
```

## Tests

`npm test` checks the scoring rules. `npm run test:e2e` drives the built app in a real browser against a real database: Postgres with `supabase/setup.sql` run over a finished Boxing Day, behind the same data API Supabase uses. It needs a throwaway Postgres:

```bash
docker run -d --name party-test -p 54329:5432 -e POSTGRES_PASSWORD=postgres postgres:16
npx playwright install chromium
npm run test:e2e
```

There is no Supabase Realtime server in the tests, so they cover the check every few seconds that the app falls back to, not instant updates.

On a Mac, also `brew install postgrest` and set `POSTGREST_BIN` to its path.
