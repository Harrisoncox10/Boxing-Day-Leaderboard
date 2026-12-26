// The rules: players, places and points. No React, no database.

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  colour: string;
}

// Harrison is game master, so he isn't on the board.
export const PLAYERS: Player[] = [
  { id: 'charlotte', name: 'Charlotte', colour: '#ff8fbd' },
  { id: 'terry', name: 'Terry', colour: '#ff8a1f' },
  { id: 'glenn', name: 'Glenn', colour: '#4fb9f5' },
  { id: 'dean', name: 'Dean', colour: '#8e6bf2' },
  { id: 'jodie', name: 'Jodie', colour: '#1fbfa4' },
  { id: 'jessica', name: 'Jessica', colour: '#ffc928' },
  { id: 'denise', name: 'Denise', colour: '#d948bd' },
  { id: 'tony', name: 'Tony', colour: '#8fcb2e' },
  { id: 'harvey', name: 'Harvey', colour: '#3563e0' },
  { id: 'tash', name: 'Tash', colour: '#a5693d' },
];

export const playerById = Object.fromEntries(PLAYERS.map((p) => [p.id, p])) as Record<PlayerId, Player>;

/** 1st gets the first number, 2nd the second, and so on. Everyone else gets nothing. */
export const DEFAULT_POINTS = [5, 4, 3, 2, 1];

export type Mode = 'order' | 'high' | 'low';

export interface Game {
  id: string;
  name: string;
  mode: Mode;
  status: 'live' | 'done';
  /** Finishing order, for mode 'order'. */
  order: PlayerId[];
  /** Players level with whoever is just above them in `order`. */
  ties: PlayerId[];
  /** What was typed, for modes 'high' and 'low'. */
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
 * league's points, for rounds without their own.
 */
export function results(game: Game, usual: number[]): Result[] {
  const points = game.points ?? usual;
  const dsq = new Set(game.dsq);
  const placed: { id: PlayerId; place: number }[] = [];

  if (game.mode === 'order') {
    game.order
      .filter((id) => !dsq.has(id) && playerById[id])
      .forEach((id, i) => {
        const tied = i > 0 && game.ties.includes(id);
        placed.push({ id, place: tied ? placed[i - 1].place : i + 1 });
      });
  } else {
    const sign = game.mode === 'high' ? -1 : 1;
    PLAYERS.map((p) => ({ id: p.id, value: parseScore(game.scores[p.id]) }))
      .filter((r): r is { id: string; value: number } => r.value !== null && !dsq.has(r.id))
      .sort((a, b) => sign * (a.value - b.value))
      .forEach((r, i, all) => {
        const tied = i > 0 && all[i - 1].value === r.value;
        placed.push({ id: r.id, place: tied ? placed[i - 1].place : i + 1 });
      });
  }

  const seen = new Set(placed.map((r) => r.id));
  const score = (id: PlayerId) => (game.mode === 'order' ? '' : (game.scores[id] ?? '').trim());
  return [
    ...placed.map((r) => ({ ...r, points: points[r.place - 1] ?? 0, dsq: false, score: score(r.id) })),
    ...PLAYERS.filter((p) => !seen.has(p.id)).map((p) => ({
      id: p.id,
      place: null,
      points: 0,
      dsq: dsq.has(p.id),
      score: score(p.id),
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
export function standings(league: League, exceptGameId?: string): Standing[] {
  const total: Record<PlayerId, number> = {};
  const wins: Record<PlayerId, number> = {};
  for (const game of league.games) {
    if (game.status !== 'done' || game.id === exceptGameId) continue;
    for (const r of results(game, league.points)) {
      total[r.id] = (total[r.id] ?? 0) + r.points;
      if (r.place === 1) wins[r.id] = (wins[r.id] ?? 0) + 1;
    }
  }
  const rows = PLAYERS.map((p) => ({ id: p.id, total: Math.max(0, (total[p.id] ?? 0) + (league.bonus[p.id] ?? 0)), bonus: league.bonus[p.id] ?? 0, wins: wins[p.id] ?? 0 })).sort(
    (a, b) => b.total - a.total || b.wins - a.wins,
  );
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
