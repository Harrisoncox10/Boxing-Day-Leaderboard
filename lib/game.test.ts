import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENTS, PEOPLE, eventBySlug, personById, CURRENT_EVENT } from './events.ts';
import { DEFAULT_POINTS, addBonus, emptyLeague, listNames, newGame, ordinal, parseScore, results as score, standings as table, type Game, type League } from './game.ts';

const boxingDay = eventBySlug('boxing-day')!.roster;
const newYear = eventBySlug('new-years-eve')!.roster;
const results = (game: Game, points: number[]) => score(game, points, boxingDay);
const standings = (league: League, except?: string) => table(league, boxingDay, except);

const points = (rows: { id: string; points: number }[]) => Object.fromEntries(rows.filter((r) => r.points).map((r) => [r.id, r.points]));

test('tapped order gives 5, 4, 3, 2, 1 and nothing after fifth', () => {
  const g = { ...newGame('Darts', 'order'), order: ['tony', 'dean', 'tash', 'glenn', 'jodie', 'terry'] };
  assert.deepEqual(points(results(g, DEFAULT_POINTS)), { tony: 5, dean: 4, tash: 3, glenn: 2, jodie: 1 });
});

test('highest and lowest wins', () => {
  const scores = { tony: '10', dean: '-2', tash: '7.5' };
  assert.deepEqual(points(results({ ...newGame('a', 'high'), scores }, DEFAULT_POINTS)), { tony: 5, tash: 4, dean: 3 });
  assert.deepEqual(points(results({ ...newGame('a', 'low'), scores }, DEFAULT_POINTS)), { dean: 5, tash: 4, tony: 3 });
});

test('ties share a place and skip the next', () => {
  const scored = results({ ...newGame('a', 'high'), scores: { tony: '9', dean: '9.0', tash: '1' } }, DEFAULT_POINTS);
  assert.deepEqual(points(scored), { tony: 5, dean: 5, tash: 3 });
  const tapped = results({ ...newGame('a', 'order'), order: ['tony', 'dean', 'tash'], ties: ['dean'] }, DEFAULT_POINTS);
  assert.deepEqual(points(tapped), { tony: 5, dean: 5, tash: 3 });
});

test('a disqualified player scores nothing and everyone below moves up', () => {
  const scored = results({ ...newGame('a', 'high'), scores: { tony: '9', dean: '8' }, dsq: ['tony'] }, DEFAULT_POINTS);
  assert.deepEqual(points(scored), { dean: 5 });
  assert.equal(scored.find((r) => r.id === 'tony')?.dsq, true);
  const tapped = results({ ...newGame('a', 'order'), order: ['tony', 'dean'], ties: ['dean'], dsq: ['tony'] }, DEFAULT_POINTS);
  assert.deepEqual(points(tapped), { dean: 5 });
});

test('scores can be times, and rubbish is ignored', () => {
  assert.equal(parseScore('1:23.5'), 83.5);
  assert.equal(parseScore('1:00:01'), 3601);
  assert.equal(parseScore('-4'), -4);
  assert.equal(parseScore('0'), 0);
  for (const bad of ['', '-', '.', 'abc', '1:', undefined]) assert.equal(parseScore(bad), null);
});

test('each event has its own people', () => {
  assert.equal(CURRENT_EVENT, 'new-years-eve');
  assert.ok(newYear.includes('james') && newYear.includes('liv'));
  assert.ok(!newYear.includes('harvey') && !newYear.includes('tash'));
  assert.ok(boxingDay.includes('harvey') && boxingDay.includes('tash'));
  assert.ok(!boxingDay.includes('james') && !boxingDay.includes('liv'));
  for (const event of EVENTS) {
    assert.equal(event.roster.length, 10);
    assert.equal(new Set(event.roster).size, event.roster.length);
    assert.ok(event.roster.every((id) => personById[id]));
  }
  assert.ok(!PEOPLE.some((p) => p.name === 'Harrison'), 'the game master has no score');
});

test('somebody who isn’t in the event never takes a place', () => {
  const order = { ...newGame('a', 'order'), order: ['tash', 'james', 'liv'] };
  assert.deepEqual(points(score(order, DEFAULT_POINTS, newYear)), { james: 5, liv: 4 });
  const typed = { ...newGame('a', 'high'), scores: { tash: '99', liv: '1' } };
  assert.deepEqual(points(score(typed, DEFAULT_POINTS, newYear)), { liv: 5 });
});

test('names read naturally', () => {
  assert.deepEqual([['A'], ['A', 'B'], ['A', 'B', 'C']].map(listNames), ['A', 'A & B', 'A, B & C']);
});

test('the table adds up finished games only', () => {
  const league = emptyLeague();
  const a = { ...newGame('a', 'order'), status: 'done' as const, order: ['tony', 'dean'] };
  const b = { ...newGame('b', 'order'), status: 'done' as const, order: ['dean', 'tony'] };
  const c = { ...newGame('c', 'order'), order: ['tash'] };
  league.games = [a, b, c];
  const table = standings(league);
  assert.deepEqual(
    table.slice(0, 3).map((r) => [r.total, r.rank, r.joint]),
    [
      [9, 1, true],
      [9, 1, true],
      [0, 3, true],
    ],
  );
  assert.equal(standings(league, b.id)[0].id, 'tony');
});

test('a round can have its own points without changing the others', () => {
  const league = emptyLeague();
  const round = (id: string) => ({ ...newGame(id, 'order'), status: 'done' as const, order: ['tony', 'dean'] });
  league.games = [round('a'), { ...round('b'), points: [10, 0, 0, 0, 0] }];
  assert.deepEqual(
    standings(league)
      .slice(0, 2)
      .map((r) => [r.id, r.total]),
    [
      ['tony', 15],
      ['dean', 4],
    ],
  );
  league.points = [6, 5, 4, 3, 2];
  assert.deepEqual(
    standings(league)
      .slice(0, 2)
      .map((r) => [r.id, r.total]),
    [
      ['tony', 16],
      ['dean', 5],
    ],
  );
  league.games[1].points = null;
  assert.equal(standings(league)[0].total, 12);
});

test('points added by hand count towards the table', () => {
  let league = emptyLeague();
  league.games = [{ ...newGame('a', 'order'), status: 'done' as const, order: ['tony', 'dean'] }];
  league = addBonus(addBonus(league, 'dean', 1), 'dean', 1);
  assert.deepEqual(
    standings(league)
      .slice(0, 2)
      .map((r) => [r.id, r.total, r.bonus]),
    [
      ['dean', 6, 2],
      ['tony', 5, 0],
    ],
  );
  assert.equal(standings(addBonus(league, 'tash', -3)).find((r) => r.id === 'tash')?.total, 0);
});

test('ordinals', () => assert.deepEqual([1, 2, 3, 4, 11, 21].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '21st']));

test('exact points are what was typed, whatever the points per place', () => {
  const g: Game = {
    ...newGame('a', 'exact'),
    scores: { tony: '12', dean: '12', tash: '-3', glenn: '0', jodie: '1:20', terry: '50', harvey: '2.5' },
    dsq: ['terry'],
    points: [100],
  };
  assert.deepEqual(points(results(g, DEFAULT_POINTS)), { tony: 12, dean: 12, harvey: 2.5, tash: -3 });
  assert.deepEqual(
    results(g, DEFAULT_POINTS)
      .filter((r) => r.place)
      .map((r) => [r.id, r.place]),
    [
      ['dean', 1],
      ['tony', 1],
      ['harvey', 3],
      ['glenn', 4],
      ['tash', 5],
    ],
  );
  const league: League = {
    ...emptyLeague(),
    games: [
      { ...g, status: 'done' },
      { ...newGame('b', 'exact'), status: 'done', scores: { harvey: '0.1', tash: '1' } },
    ],
    bonus: { harvey: 0.2 },
  };
  const totals = Object.fromEntries(standings(league).map((r) => [r.id, r.total]));
  assert.equal(totals.harvey, 2.8);
  assert.equal(totals.tash, 0);
});
