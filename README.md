# The Boxing Day Bout

A family games leaderboard. The TV shows the table, the phone runs it.

- `/` is the TV. Click **Ring the bell** once for full screen and sound.
- `/host` is the phone remote, behind a PIN.

## How it scores

- 1st to 5th get 5, 4, 3, 2 and 1 points. Change these for every round on the phone under TV & setup, or for a single round on that round's screen.
- Each round is tapped in finishing order, or scored by highest or lowest number (or time).
- Level players share the place and its points, and the next place is skipped.
- The host can add or take points by hand on the phone's Table tab.
- Disqualified players score nothing, and everyone below moves up.

The rules are in `lib/game.ts`, tested by `npm test`. Players are listed there too.

## Setup

It uses its own `boxing_day` schema, so it can share a Supabase project with other apps.

1. Run `supabase/setup.sql` in the SQL editor. The result is the phone's PIN.
2. In Project Settings → Data API, add `boxing_day` to the **end** of Exposed schemas. `public` must stay first.
3. In Vercel, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, then redeploy. Never use the secret or service role key.

Without those variables it runs as a demo that stays in one browser.

Player photos live in the database, not in this public repository. Add or change them from the phone.

```bash
npm install
npm run dev
```
