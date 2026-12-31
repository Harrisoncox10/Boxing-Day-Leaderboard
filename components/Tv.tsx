'use client';

import confetti from 'canvas-confetti';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { eventBySlug, personById, type PartyEvent, type PlayerId } from '@/lib/events';
import { listNames, ordinal, results, standings, type Game, type League, type Result, type Scene, type Standing } from '@/lib/game';
import * as sound from '@/lib/sound';
import { TROUBLE, isDemo, useLeague, type Photos } from '@/lib/store';
import { Clock, Midnight, isMidnight, useCountdown } from './Midnight';
import { Face, Trophy, tint } from './bits';

const SPRING = { type: 'spring', stiffness: 260, damping: 20 } as const;
const names = (ids: PlayerId[]) => listNames(ids.map((id) => personById[id].name));

const EventContext = createContext<PartyEvent>(null!);
const useEvent = () => useContext(EventContext);

/** Party poppers from the corners, or fireworks in the sky. */
function burst({ theme, confetti: colors }: PartyEvent) {
  const base = { colors, disableForReducedMotion: true };
  if (theme === 'midnight') {
    for (let i = 0; i < 3; i++) {
      const origin = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.4 };
      setTimeout(
        () =>
          void confetti({
            ...base,
            origin,
            colors: [colors[i % colors.length], '#ffffff'],
            particleCount: 110,
            spread: 360,
            startVelocity: 38,
            gravity: 0.55,
            decay: 0.92,
            ticks: 150,
            scalar: 1.1,
            shapes: ['circle', 'star'],
          }),
        i * 260,
      );
    }
    return;
  }
  const popper = { ...base, scalar: 1.5, startVelocity: 65, ticks: 260, particleCount: 140, spread: 75 };
  void confetti({ ...popper, angle: 60, origin: { x: 0, y: 0.95 } });
  void confetti({ ...popper, angle: 120, origin: { x: 1, y: 0.95 } });
}

export function Tv({ slug }: { slug: string }) {
  const event = eventBySlug(slug)!;
  const { copy, theme, countdown } = event;
  const { league, photos, closed, trouble } = useLeague(slug);
  const left = useCountdown(closed ? undefined : countdown?.to);
  const celebrate = useCallback(() => burst(event), [event]);
  // A finished event has no remote, so the TV has its own buttons.
  const [replay, setReplay] = useState<{ scene: Scene; nonce: number }>({ scene: 'board', nonce: 0 });
  const [started, setStarted] = useState(false);
  // The last reveal this screen has finished, and the last one counted in the table.
  const [shown, setShown] = useState<number | null>(null);
  const [counted, setCounted] = useState<number | null>(null);

  const nonce = league?.tv.nonce;
  // Opening or refreshing the page never replays an old reveal.
  if (nonce !== undefined && shown === null) {
    setShown(nonce);
    setCounted(nonce);
  }

  useEffect(() => {
    if (shown === null || shown === counted) return;
    const t = setTimeout(() => setCounted(shown), 900);
    return () => clearTimeout(t);
  }, [shown, counted]);

  // Stop the laptop dimming mid-party.
  useEffect(() => {
    if (!started) return;
    let lock: WakeLockSentinel | undefined;
    const hold = () => {
      if (document.visibilityState === 'visible')
        navigator.wakeLock
          ?.request('screen')
          .then((l) => (lock = l))
          .catch(() => {});
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [started]);

  const liveId = league?.games.findLast((g) => g.status === 'live')?.id;
  const lastLive = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (liveId && lastLive.current !== liveId && started) sound.start(theme);
    lastLive.current = liveId;
  }, [liveId, started, theme]);

  if (!league || shown === null) {
    return (
      <main className="tv tv-wait" data-theme={theme}>
        <Trophy theme={theme} />
        <p role="status">{trouble ? TROUBLE[trouble] : copy.loading}</p>
      </main>
    );
  }

  const scene = closed ? replay.scene : league.tv.scene;
  const { gameId } = league.tv;
  const revealing = scene === 'reveal' ? league.games.find((g) => g.id === gameId && g.status === 'done') : undefined;
  const pending = revealing && nonce !== shown ? revealing : undefined;
  const uncounted = revealing && nonce !== counted ? revealing.id : undefined;

  const start = () => {
    sound.unlock();
    sound.start(theme);
    setStarted(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <EventContext value={event}>
      <MotionConfig reducedMotion="user">
        <main className="tv" data-theme={theme}>
          <Lights />
          <Board league={league} photos={photos} except={uncounted} closed={closed} left={left} onReplay={() => setReplay({ scene: 'champion', nonce: replay.nonce + 1 })} />
          <AnimatePresence>
            {pending && <Reveal key={`r${nonce}`} game={pending} round={roundOf(league, pending)} points={league.points} photos={photos} onDone={() => setShown(nonce!)} />}
            {scene === 'champion' && <Champion key={`c${closed ? replay.nonce : nonce}`} league={league} photos={photos} />}
            {countdown && isMidnight(left) && <Midnight key="midnight" left={left!} year={countdown.year} celebrate={celebrate} />}
          </AnimatePresence>
          <div className="tv-buttons">
            {closed && scene === 'champion' && <button onClick={() => setReplay({ scene: 'board', nonce: replay.nonce + 1 })}>Show the table</button>}
            {!started && (
              <button onClick={start}>
                {copy.start} <small>full screen, with sound</small>
              </button>
            )}
          </div>
          {(trouble || isDemo) && <p className="tv-note">{trouble ? 'Reconnecting…' : 'Demo: not connected to Supabase'}</p>}
        </main>
      </MotionConfig>
    </EventContext>
  );
}

const roundOf = (league: League, game: Game) => league.games.indexOf(game) + 1;

function Lights() {
  const { confetti: colours } = useEvent();
  return (
    <div className="lights" aria-hidden="true">
      {Array.from({ length: 23 }, (_, i) => (
        <i key={i} style={{ '--i': i, '--l': colours[i % colours.length] } as CSSProperties} />
      ))}
    </div>
  );
}

// ───────────────────────── the table ─────────────────────────

function Board({
  league,
  photos,
  except,
  closed,
  left,
  onReplay,
}: {
  league: League;
  photos: Photos;
  except?: string;
  closed: boolean;
  left: number | null;
  onReplay: () => void;
}) {
  const { copy, roster, countdown } = useEvent();
  const table = useMemo(() => standings(league, roster, except), [league, roster, except]);
  const done = league.games.filter((g) => g.status === 'done' && g.id !== except);
  const live = league.games.findLast((g) => g.status === 'live');
  const last = done.at(-1);
  const lastResults = last ? results(last, league.points, roster).filter((r) => r.points > 0) : [];
  const gained = Object.fromEntries(lastResults.map((r) => [r.id, r.points]));
  const top = Math.max(table[0].total, 1);
  const leaders = table.filter((r) => r.rank === 1 && r.total > 0);
  // Space kept at the end of the longest ribbon for the face and the numbers.
  const digits = Math.max(...table.map((r) => `${r.total}${gained[r.id] ?? ''}`.length));
  const room = 11.5 + 1.5 * Math.max(0, digits - 3);

  return (
    <>
      <header className="tv-head">
        <h1>
          <span>{copy.title[0]}</span> {copy.title[1]} <span>{copy.title[2]}</span>
        </h1>
        {countdown && left !== null && <Clock left={left} year={countdown.year} />}
        {closed && leaders.length > 0 && (
          <button className="replay" onClick={onReplay}>
            Replay the finale
          </button>
        )}
        <AnimatePresence mode="wait">
          <motion.p key={live?.id ?? 'none'} className={`ticket ${live ? 'is-live' : ''}`} initial={{ y: '-150%' }} animate={{ y: 0 }} exit={{ y: '-150%' }} transition={SPRING}>
            {live ? (
              <>
                <b>Round {roundOf(league, live)}</b> {live.name}
              </>
            ) : (
              <b>{closed ? 'Final result' : done.length ? `${done.length} ${done.length === 1 ? 'round' : 'rounds'} down` : copy.idle}</b>
            )}
          </motion.p>
        </AnimatePresence>
      </header>

      <aside className="corner">
        <Leader leaders={leaders} photos={photos} closed={closed} />
        <AnimatePresence mode="popLayout">
          {last && (
            <motion.section key={last.id} className="last-round" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <h2>
                Round {roundOf(league, last)}: {last.name}
              </h2>
              <ol>
                {lastResults.slice(0, 5).map((r) => (
                  <li key={r.id}>
                    <Face id={r.id} photos={photos} />
                    <b>+{r.points}</b>
                  </li>
                ))}
              </ol>
            </motion.section>
          )}
        </AnimatePresence>
      </aside>

      <ol className="board">
        {table.map((row) => (
          <Row key={row.id} row={row} width={row.total / top} room={room} gained={gained[row.id]} photos={photos} />
        ))}
      </ol>
    </>
  );
}

function Leader({ leaders, photos, closed }: { leaders: Standing[]; photos: Photos; closed: boolean }) {
  const { copy, theme } = useEvent();
  const key = leaders
    .map((l) => l.id)
    .sort()
    .join();
  return (
    <section className="leader">
      <AnimatePresence mode="wait">
        <motion.div
          key={key}
          className="leader-in"
          initial={{ scale: 0.6, rotate: -8, opacity: 0 }}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          transition={SPRING}
        >
          {leaders.length === 0 ? (
            <>
              <Trophy theme={theme} big />
              <h2>{copy.noLeader}</h2>
            </>
          ) : (
            <>
              <div className={`leader-faces n${Math.min(leaders.length, 4)}`}>
                {leaders.slice(0, 4).map((l) => (
                  <Face key={l.id} id={l.id} photos={photos} />
                ))}
              </div>
              <Trophy theme={theme} />
              <p>{leaders.length > 1 ? (closed ? copy.jointChampions : copy.jointLeaders) : closed ? copy.champion : copy.leader}</p>
              <h2 className={leaders.length > 1 ? 'is-long' : ''}>{leaders.length > 3 ? `${leaders.length} people` : names(leaders.map((l) => l.id))}</h2>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </section>
  );
}

function Row({ row, width, room, gained, photos }: { row: Standing; width: number; room: number; gained?: number; photos: Photos }) {
  return (
    <motion.li layout="position" transition={{ type: 'spring', stiffness: 60, damping: 14 }} className={row.total > 0 && row.rank === 1 ? 'is-first' : ''} style={tint(row.id)}>
      <span className="rank">{row.total > 0 ? row.rank : '–'}</span>
      <span className="name">{personById[row.id].name}</span>
      <span className="track">
        <span className="ribbon" style={{ width: `calc((100% - ${room}em) * ${width})` }} />
        <Face id={row.id} photos={photos} />
        <b className="total">{row.total}</b>
        {gained ? <b className="gained">+{gained}</b> : null}
      </span>
    </motion.li>
  );
}

// ───────────────────────── one round's results ─────────────────────────

/** Groups level players, worst place first. */
function byPlace(rows: Result[]): Result[][] {
  const groups = new Map<number, Result[]>();
  for (const r of rows) if (r.place !== null) groups.set(r.place, [...(groups.get(r.place) ?? []), r]);
  return [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([, group]) => group);
}

function Reveal({ game, round, points, photos, onDone }: { game: Game; round: number; points: number[]; photos: Photos; onDone: () => void }) {
  const event = useEvent();
  // What to show is fixed when the reveal starts, so a late edit can't jumble it.
  const [{ groups, rest, dsq }] = useState(() => {
    const all = results(game, points, event.roster);
    return {
      groups: byPlace(all.filter((r) => r.points > 0)),
      rest: all.filter((r) => r.place !== null && r.points <= 0),
      dsq: all.filter((r) => r.dsq),
    };
  });
  // 0: title card. 1: also-rans and DSQs. Then one step per place, and a hold.
  const [step, setStep] = useState(0);
  const lastStep = groups.length + 1;
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const winnerNext = step === lastStep - 1;
    // With lots of places to get through, the ones below 5th go by quickly.
    const early = step > 1 && step < lastStep - 5;
    const wait = step === 0 ? 2600 : step === lastStep ? 8000 : winnerNext ? 3200 : step === 1 && !rest.length && !dsq.length ? 500 : early ? 900 : 1700;
    if (step === 0) sound.start(event.theme);
    if (step === 1 && dsq.length) sound.thud();
    if (step > 1 && step < lastStep) sound.pop(step);
    if (winnerNext) sound.drumroll(wait / 1000);
    if (step === lastStep) {
      sound.fanfare();
      burst(event);
    }
    const t = setTimeout(() => (step === lastStep ? done.current() : setStep(step + 1)), wait);
    return () => clearTimeout(t);
  }, [step, lastStep, rest.length, dsq.length, event]);

  const people = groups.reduce((n, g) => n + g.length, 0);

  return (
    <motion.div className="stage" initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={{ type: 'spring', stiffness: 90, damping: 18 }}>
      <motion.div className="stage-title" animate={step === 0 ? { scale: 1, y: '17em' } : { scale: 0.5, y: '0em' }} initial={{ scale: 1.6, y: '17em' }} transition={SPRING}>
        <p>Round {round}</p>
        <h2>{game.name}</h2>
      </motion.div>

      {step > 0 && (
        <div className="stairs" style={{ '--n': Math.max(people, 5) } as CSSProperties}>
          {groups.map((group, g) =>
            group.map((r) => (
              <div key={r.id} className={`stair ${r.place === 1 ? 'is-first' : ''}`} style={tint(r.id)}>
                {step >= g + 2 && (
                  <motion.div className="stair-in" initial={{ y: '110%' }} animate={{ y: 0 }} transition={SPRING}>
                    <Face id={r.id} photos={photos} />
                    <h3>{personById[r.id].name}</h3>
                    <div className="block" style={{ height: `${7 + (14 * (g + 1)) / groups.length}em` }}>
                      <b>{ordinal(r.place!)}</b>
                      <span>+{r.points}</span>
                      {r.score && <small>{r.score}</small>}
                    </div>
                  </motion.div>
                )}
              </div>
            )),
          )}
        </div>
      )}

      {step > 0 && (rest.length > 0 || dsq.length > 0) && (
        <motion.div className="also" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}>
          {rest.map((r) => (
            <span key={r.id}>
              <Face id={r.id} photos={photos} />
              <b>{ordinal(r.place!)}</b>
            </span>
          ))}
          {dsq.map((r) => (
            <motion.span
              key={r.id}
              className="is-dsq"
              initial={{ scale: 3, rotate: 25, opacity: 0 }}
              animate={{ scale: 1, rotate: -4, opacity: 1 }}
              transition={{ ...SPRING, delay: 0.1 }}
            >
              <Face id={r.id} photos={photos} />
              <em>DSQ</em>
            </motion.span>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}

// ───────────────────────── the belt ─────────────────────────

function Champion({ league, photos }: { league: League; photos: Photos }) {
  const event = useEvent();
  const { copy, theme, roster } = event;
  const [table] = useState(() => standings(league, roster).filter((r) => r.total > 0));
  const champions = table.filter((r) => r.rank === 1);
  const second = table.filter((r) => r.rank > 1 && r.rank === table[champions.length]?.rank);
  const third = table.slice(champions.length + second.length).filter((r, _, all) => r.rank === all[0].rank);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const wait = [2600, 2600, 4200][step];
    if (step === 0) sound.start(theme);
    if (step === 1 || step === 2) sound.pop(step * 2);
    if (step === 2) sound.drumroll(4.2);
    if (step < 3) {
      const t = setTimeout(() => setStep(step + 1), wait);
      return () => clearTimeout(t);
    }
    sound.fanfare();
    const cheer = () => burst(event);
    cheer();
    const party = setInterval(cheer, 2200);
    return () => clearInterval(party);
  }, [step, theme, event]);

  if (!champions.length) return null;

  return (
    <motion.div className="stage champion" initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }} transition={{ type: 'spring', stiffness: 90, damping: 18 }}>
      <div className="rays" aria-hidden="true" />
      <Runner rows={third} show={step >= 1} photos={photos} />
      <div className="champ">
        {step < 3 ? (
          <motion.div key="wait" className="champ-wait" animate={step === 2 ? { rotate: [-2, 2, -2] } : {}} transition={step === 2 ? { repeat: Infinity, duration: 0.18 } : {}}>
            <Trophy theme={theme} big />
            <h2>And your champion is…</h2>
          </motion.div>
        ) : (
          <motion.div
            key="champ"
            className="champ-in"
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 160, damping: 11 }}
          >
            <div className={`leader-faces n${Math.min(champions.length, 4)}`}>
              {champions.slice(0, 4).map((r) => (
                <Face key={r.id} id={r.id} photos={photos} />
              ))}
            </div>
            <Trophy theme={theme} />
            <h2 className={champions.length > 1 ? 'is-long' : ''}>{names(champions.map((r) => r.id))}</h2>
            <p>
              {champions.length > 1 ? copy.jointChampions : copy.champion}, {champions[0].total} points
            </p>
          </motion.div>
        )}
      </div>
      <Runner rows={second} show={step >= 2} photos={photos} />
    </motion.div>
  );
}

function Runner({ rows, show, photos }: { rows: Standing[]; show: boolean; photos: Photos }) {
  return (
    <div className="runner">
      {show && rows.length > 0 && (
        <motion.div initial={{ y: 300, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={SPRING}>
          <div className={`runner-faces ${rows.length > 1 ? 'is-many' : ''}`}>
            {rows.slice(0, 4).map((r) => (
              <Face key={r.id} id={r.id} photos={photos} />
            ))}
          </div>
          <h3>{rows.length > 3 ? `${rows.length} people` : names(rows.map((r) => r.id))}</h3>
          <p>
            {ordinal(rows[0].rank)}, {rows[0].total} points
          </p>
        </motion.div>
      )}
    </div>
  );
}
