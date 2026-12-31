// The rules: places and points. No React, no database.

import type { PlayerId } from './events.ts';

/** 1st gets the first number, 2nd the second, and so on. Everyone else gets nothing. */
export const DEFAULT_POINTS = [5, 4, 3, 2, 1];

/** 'exact' rounds have no points per place: what's typed is what each player gets. */
export type Mode = 'order' | 'high' | 'low' | 'exact';

export interface Game {
  id: string;
  name: string;
  mode: Mode;
  status: 'live' | 'done';
  /** Finishing order, for mode 'order'. */
  order: PlayerId[];
  /** Players level with whoever is just above them in `order`. */
  ties: PlayerId[];
  /** What was typed, for every mode but 'order'. */
  scores: Record<PlayerId, string>;
  dsq: PlayerId[];
  /** This round's own points per place. Without them it uses the league's. */
  points?: number[] | null;
}

export type Scene = 'board' | 'reveal' | 'champion';

export interface League {
  games: Game[];
  points: number[];
  /** Points the host has added (or taken away) by hand. */
  bonus: Record<PlayerId, number>;
  /** What the TV should show. A new nonce makes it (re)start. */
  tv: { scene: Scene; gameId?: string; nonce: number };
}

export const emptyLeague = (): League => ({ games: [], points: DEFAULT_POINTS, bonus: {}, tv: { scene: 'board', nonce: 0 } });

export function newGame(name: string, mode: Mode): Game {
  return {
    id: `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    mode,
    status: 'live',
    order: [],
    ties: [],
    scores: {},
    dsq: [],
  };
}

/** Accepts 12, -3, 4.5 and times such as 1:23.4. Anything else is null. */
export function parseScore(text: string | undefined): number | null {
  const t = (text ?? '').trim().replace(',', '.').replace('−', '-');
  if (!/^-?\d*\.?\d*$|^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(t) || !/\d/.test(t)) return null;
  if (!t.includes(':')) return Number(t);
  return t.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

/** What a typed score is worth in this mode. Points can't be a time. */
export const readScore = (mode: Mode, text: string | undefined) => (mode === 'exact' && text?.includes(':') ? null : parseScore(text));

export interface Result {
  id: PlayerId;
  /** null when disqualified or didn't play. */
  place: number | null;
  points: number;
  dsq: boolean;
  score: string;
}

/**
 * Places and points for one game. Level players share the place and its
 * points, and the next place is skipped (1st, 1st, 3rd). `usual` is the
 * league's points, for rounds without their own. Only the roster counts.
 */
export function results(game: Game, usual: number[], roster: PlayerId[]): Result[] {
  const points = game.points ?? usual;
  const dsq = new Set(game.dsq);
  const placed: { id: PlayerId; place: number }[] = [];

  if (game.mode === 'order') {
    game.order
      .filter((id) => !dsq.has(id) && roster.includes(id))
      .forEach((id, i) => {
        const tied = i > 0 && game.ties.includes(id);
        placed.push({ id, place: tied ? placed[i - 1].place : i + 1 });
      });
  } else {
    const sign = game.mode === 'low' ? 1 : -1;
    roster
      .map((id) => ({ id, value: readScore(game.mode, game.scores[id]) }))
      .filter((r): r is { id: string; value: number } => r.value !== null && !dsq.has(r.id))
      .sort((a, b) => sign * (a.value - b.value))
      .forEach((r, i, all) => {
        const tied = i > 0 && all[i - 1].value === r.value;
        placed.push({ id: r.id, place: tied ? placed[i - 1].place : i + 1 });
      });
  }

  const seen = new Set(placed.map((r) => r.id));
  const typed = game.mode === 'high' || game.mode === 'low';
  const score = (id: PlayerId) => (typed ? (game.scores[id] ?? '').trim() : '');
  const earned = (r: { id: PlayerId; place: number }) => (game.mode === 'exact' ? readScore('exact', game.scores[r.id])! : (points[r.place - 1] ?? 0));
  return [
    ...placed.map((r) => ({ ...r, points: earned(r), dsq: false, score: score(r.id) })),
    ...roster
      .filter((id) => !seen.has(id))
      .map((id) => ({
        id,
        place: null,
        points: 0,
        dsq: dsq.has(id),
        score: score(id),
      })),
  ];
}

export interface Standing {
  id: PlayerId;
  /** Round points plus bonus, never below zero. */
  total: number;
  bonus: number;
  wins: number;
  rank: number;
  joint: boolean;
}

/** The overall table. Level on points is a shared rank; most wins is listed first. */
export function standings(league: League, roster: PlayerId[], exceptGameId?: string): Standing[] {
  const total: Record<PlayerId, number> = {};
  const wins: Record<PlayerId, number> = {};
  for (const game of league.games) {
    if (game.status !== 'done' || game.id === exceptGameId) continue;
    for (const r of results(game, league.points, roster)) {
      total[r.id] = (total[r.id] ?? 0) + r.points;
      if (r.place === 1) wins[r.id] = (wins[r.id] ?? 0) + 1;
    }
  }
  const rows = roster
    .map((id) => {
      const bonus = league.bonus[id] ?? 0;
      return { id, total: Math.max(0, Math.round(((total[id] ?? 0) + bonus) * 100) / 100), bonus, wins: wins[id] ?? 0 };
    })
    .sort((a, b) => b.total - a.total || b.wins - a.wins);
  return rows.map((row) => ({
    ...row,
    rank: rows.findIndex((r) => r.total === row.total) + 1,
    joint: rows.filter((r) => r.total === row.total).length > 1,
  }));
}

/** Adds to (or takes from) one player's total by hand. */
export function addBonus(league: League, id: PlayerId, by: number): League {
  return { ...league, bonus: { ...league.bonus, [id]: (league.bonus[id] ?? 0) + by } };
}

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
}

/** "Dean", "Dean & Liv", "Dean, Liv & Tony". */
export function listNames(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
}
