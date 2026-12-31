'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { EVENTS, eventBySlug, personById, type PartyEvent, type PlayerId } from '@/lib/events';
import { DEFAULT_POINTS, addBonus, emptyLeague, listNames, newGame, ordinal, readScore, results, standings, type Game, type League, type Mode } from '@/lib/game';
import { REFUSED, TROUBLE, checkPin, isDemo, useLeague, type Photos } from '@/lib/store';
import { Face, Trophy, tint } from './bits';

type Update = (change: (league: League) => League) => Promise<boolean>;
const EventContext = createContext<PartyEvent>(null!);
const useEvent = () => useContext(EventContext);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const MODES: [Mode, string][] = [
  ['order', 'Tap in order'],
  ['high', 'Highest wins'],
  ['low', 'Lowest wins'],
  ['exact', 'Exact points'],
];

export function Host({ slug }: { slug: string }) {
  const event = eventBySlug(slug)!;
  return (
    <EventContext value={event}>
      <main className="host" data-theme={event.theme}>
        <Remote />
      </main>
    </EventContext>
  );
}

function Remote() {
  const { slug } = useEvent();
  const { league, photos, closed, trouble, update, savePhoto, setClosed } = useLeague(slug);
  const [pin, setPin] = useState<string | null>(null);
  const [tab, setTab] = useState<'rounds' | 'table' | 'tv'>('rounds');
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => setPin(isDemo ? 'demo' : (localStorage.getItem('bd:pin') ?? '')), []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(t);
  }, [message]);

  if (pin === null) return null;
  if (!pin) return <PinScreen onPin={setPin} />;
  if (!league)
    return (
      <p className="host-wait" role="status">
        {trouble ? TROUBLE[trouble] : 'Loading…'}
      </p>
    );

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
      return true;
    } catch (e) {
      const text = e instanceof Error ? e.message : '';
      if (text === REFUSED.pin) {
        localStorage.removeItem('bd:pin');
        setPin('');
      }
      setMessage(Object.values(REFUSED).includes(text) ? text : 'That didn’t save. Check your connection and try again.');
      return false;
    }
  };
  const change: Update = (fn) => attempt(() => update(pin, fn));
  const open = league.games.find((g) => g.id === openId);

  return (
    <>
      {open ? (
        <GameScreen key={open.id} game={open} league={league} photos={photos} closed={closed} change={change} back={() => setOpenId(null)} say={setMessage} />
      ) : (
        <>
          <header className="host-head">
            <h1>{{ rounds: 'Rounds', table: 'Table', tv: 'TV & setup' }[tab]}</h1>
            <span>{trouble ? 'Reconnecting…' : isDemo ? 'Demo, this browser only' : closed ? 'Finished' : ''}</span>
          </header>
          {tab === 'rounds' && <Rounds league={league} closed={closed} change={change} open={setOpenId} />}
          {tab === 'table' && <Table league={league} photos={photos} closed={closed} change={change} />}
          {tab === 'tv' && (
            <Setup
              league={league}
              photos={photos}
              closed={closed}
              change={change}
              say={setMessage}
              savePhoto={(id, image) => attempt(() => savePhoto(pin, id, image))}
              setClosed={(next) => attempt(() => setClosed(pin, next))}
            />
          )}
          <nav className="tabs">
            {(['rounds', 'table', 'tv'] as const).map((t) => (
              <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>
                {{ rounds: 'Rounds', table: 'Table', tv: 'TV & setup' }[t]}
              </button>
            ))}
          </nav>
        </>
      )}
      {message && (
        <p className="toast" role="status">
          {message}
        </p>
      )}
    </>
  );
}

function PinScreen({ onPin }: { onPin: (pin: string) => void }) {
  const { slug, theme, copy } = useEvent();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="pin"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const problem = await checkPin(slug, value.trim());
          if (problem) setError(REFUSED[problem] ?? problem);
          else {
            localStorage.setItem('bd:pin', value.trim());
            onPin(value.trim());
          }
        } catch {
          setError('Can’t reach the scores. Check your connection and try again.');
        }
        setBusy(false);
      }}
    >
      <Trophy theme={theme} />
      <label htmlFor="pin">{copy.pin}</label>
      <input id="pin" inputMode="numeric" autoComplete="off" autoFocus value={value} onChange={(e) => setValue(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <button className="big" disabled={busy || !value.trim()}>
        {copy.enter}
      </button>
    </form>
  );
}

// ───────────────────────── rounds ─────────────────────────

function Rounds({ league, closed, change, open }: { league: League; closed: boolean; change: Update; open: (id: string) => void }) {
  const { roster } = useEvent();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode>('order');
  const [busy, setBusy] = useState(false);

  return (
    <div className="host-body">
      {closed ? (
        <Finished />
      ) : (
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            const game = newGame(name.trim(), mode);
            setBusy(true);
            const saved = await change((l) => ({ ...l, games: [...l.games, game], tv: { scene: 'board', nonce: Date.now() } }));
            setBusy(false);
            if (saved) {
              setName('');
              open(game.id);
            }
          }}
        >
          <label htmlFor="game">Round {league.games.length + 1}</label>
          <input id="game" placeholder="What are you playing?" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <ModePicker mode={mode} onChange={setMode} />
          <button className="big" disabled={!name.trim() || busy}>
            Start round
          </button>
        </form>
      )}

      <ul className="rounds">
        {league.games
          .map((game, i) => ({ game, round: i + 1 }))
          .reverse()
          .map(({ game, round }) => {
            const winners = results(game, league.points, roster).filter((r) => r.place === 1);
            return (
              <li key={game.id}>
                <button onClick={() => open(game.id)}>
                  <b>{round}</b>
                  <span>
                    {game.name}
                    <small>
                      {game.status === 'live'
                        ? closed
                          ? 'Never finished'
                          : 'Playing now. Tap to add results'
                        : winners.length
                          ? `Won by ${listNames(winners.map((w) => personById[w.id].name))}`
                          : 'No results'}
                      {game.points && game.mode !== 'exact' && `. Points: ${game.points.join(', ')}`}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </div>
  );
}

function ModePicker({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div className="modes" role="group" aria-label="How it’s scored">
      {MODES.map(([value, label]) => (
        <button key={value} type="button" aria-pressed={mode === value} onClick={() => onChange(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Finished() {
  return <p className="card">This event is finished and its scores are locked. To change anything, open it again under TV & setup.</p>;
}

function GameScreen({
  game,
  league,
  photos,
  closed,
  change,
  back,
  say,
}: {
  game: Game;
  league: League;
  photos: Photos;
  closed: boolean;
  change: Update;
  back: () => void;
  say: (m: string) => void;
}) {
  const { roster } = useEvent();
  // Typed results stay on this phone until they're revealed, so the TV can't spoil them.
  const draftKey = `bd:draft:${game.id}`;
  const [draft, setDraft] = useState<Game>(() => {
    try {
      return { ...game, ...JSON.parse(localStorage.getItem(draftKey) ?? '{}') };
    } catch {
      return game;
    }
  });
  const [busy, setBusy] = useState(false);
  const edit = (patch: Partial<Game>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    localStorage.setItem(draftKey, JSON.stringify(next));
  };

  const round = league.games.findIndex((g) => g.id === game.id) + 1;
  const rows = results(draft, league.points, roster);
  const placed = rows.filter((r) => r.place !== null);
  const toggleDsq = (id: PlayerId) => edit({ dsq: draft.dsq.includes(id) ? draft.dsq.filter((x) => x !== id) : [...draft.dsq, id] });

  const save = async (reveal: boolean) => {
    setBusy(true);
    const final: Game = { ...draft, name: draft.name.trim() || game.name, status: 'done' };
    const saved = await change((l) => ({
      ...l,
      games: l.games.map((g) => (g.id === game.id ? final : g)),
      tv: reveal ? { scene: 'reveal', gameId: game.id, nonce: Date.now() } : l.tv,
    }));
    setBusy(false);
    if (!saved) return;
    localStorage.removeItem(draftKey);
    say(reveal ? 'Look at the TV!' : 'Saved.');
    back();
  };

  const remove = async () => {
    if (!confirm(`Delete round ${round}, ${game.name}? Its points go too.`)) return;
    if (await change((l) => ({ ...l, games: l.games.filter((g) => g.id !== game.id) }))) {
      localStorage.removeItem(draftKey);
      back();
    }
  };

  if (closed) return <PastRound game={game} round={round} points={league.points} photos={photos} back={back} />;

  return (
    <>
      <header className="host-head">
        <button className="back" onClick={back}>
          Back
        </button>
        <h1>Round {round}</h1>
      </header>
      <div className="host-body with-actions">
        <input aria-label="Game name" value={draft.name} maxLength={40} onChange={(e) => edit({ name: e.target.value })} />
        <ModePicker mode={draft.mode} onChange={(mode) => edit({ mode })} />
        {draft.mode !== 'exact' && <RoundPoints own={draft.points ?? null} usual={league.points} onChange={(points) => edit({ points })} />}
        {draft.mode === 'order' ? (
          <TapOrder draft={draft} edit={edit} toggleDsq={toggleDsq} points={league.points} photos={photos} />
        ) : (
          <TypeScores draft={draft} edit={edit} toggleDsq={toggleDsq} points={league.points} photos={photos} />
        )}
        <button className="quiet danger" onClick={remove}>
          Delete this round
        </button>
      </div>
      <div className="actions">
        <button className="quiet" disabled={!placed.length || busy} onClick={() => save(false)}>
          Just save
        </button>
        <button className="big" disabled={!placed.length || busy} onClick={() => save(true)}>
          Reveal on TV
        </button>
      </div>
    </>
  );
}

/** A round of a finished event, to look at. */
function PastRound({ game, round, points, photos, back }: { game: Game; round: number; points: number[]; photos: Photos; back: () => void }) {
  const { roster } = useEvent();
  return (
    <>
      <header className="host-head">
        <button className="back" onClick={back}>
          Back
        </button>
        <h1>Round {round}</h1>
      </header>
      <div className="host-body">
        <h2>{game.name}</h2>
        <ol className="entry">
          {results(game, points, roster)
            .filter((r) => r.place !== null || r.dsq)
            .map((r) => (
              <li key={r.id} style={tint(r.id)} className={r.dsq ? 'is-out' : ''}>
                <Place place={r.place} points={r.points} />
                <Face id={r.id} photos={photos} />
                <span className="who">{personById[r.id].name}</span>
                {r.dsq ? 'DSQ' : r.score}
              </li>
            ))}
        </ol>
      </div>
    </>
  );
}

/** Points for this round only. */
function RoundPoints({ own, usual, onChange }: { own: number[] | null; usual: number[]; onChange: (points: number[] | null) => void }) {
  const [open, setOpen] = useState(false);
  const points = own ?? usual;
  return (
    <section className="card">
      <button className="round-points" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          {own ? 'Points, this round only' : 'Points'}
          <b>{points.join(', ')}</b>
        </span>
        <u>{open ? 'Done' : 'Change'}</u>
      </button>
      {open && (
        <>
          {points.map((p, i) => (
            <Stepper key={i} label={ordinal(i + 1)} value={p} onChange={(v) => onChange(points.map((x, j) => (j === i ? v : x)))} />
          ))}
          <p className="hint">Only changes this round. It counts once you reveal or save.</p>
          {own && (
            <button className="quiet" onClick={() => onChange(null)}>
              Back to the usual {usual.join(', ')}
            </button>
          )}
        </>
      )}
    </section>
  );
}

interface EntryProps {
  draft: Game;
  edit: (patch: Partial<Game>) => void;
  toggleDsq: (id: PlayerId) => void;
  points: number[];
  photos: Photos;
}

function Dsq({ on, name, onClick }: { on: boolean; name: string; onClick: () => void }) {
  return (
    <button type="button" className="dsq" aria-pressed={on} aria-label={`DSQ ${name}`} onClick={onClick}>
      DSQ
    </button>
  );
}

function Place({ place, points }: { place: number | null; points: number }) {
  return (
    <span className="place">
      {place === null ? '' : ordinal(place)}
      {points > 0 && <small>+{points}</small>}
    </span>
  );
}

function TapOrder({ draft, edit, toggleDsq, points, photos }: EntryProps) {
  const { roster } = useEvent();
  const rows = results(draft, points, roster);
  const placed = rows.filter((r) => r.place !== null);
  const waiting = rows.filter((r) => r.place === null);
  return (
    <>
      {placed.length > 0 && (
        <ol className="entry">
          {placed.map((r, i) => (
            <li key={r.id} style={tint(r.id)}>
              <Place place={r.place} points={r.points} />
              <Face id={r.id} photos={photos} />
              <span className="who">{personById[r.id].name}</span>
              {i > 0 && (
                <button
                  className="tie"
                  aria-pressed={draft.ties.includes(r.id)}
                  onClick={() => edit({ ties: draft.ties.includes(r.id) ? draft.ties.filter((x) => x !== r.id) : [...draft.ties, r.id] })}
                >
                  Tie ↑
                </button>
              )}
              <button
                className="undo"
                aria-label={`Take ${personById[r.id].name} out`}
                onClick={() => edit({ order: draft.order.filter((x) => x !== r.id), ties: draft.ties.filter((x) => x !== r.id) })}
              >
                ✕
              </button>
            </li>
          ))}
        </ol>
      )}
      {waiting.length > 0 && <h2>{placed.length ? `Who came ${ordinal(placed.length + 1)}?` : 'Tap whoever came 1st'}</h2>}
      <ul className="waiting">
        {waiting.map((r) => (
          <li key={r.id} style={tint(r.id)} className={r.dsq ? 'is-out' : ''}>
            <button disabled={r.dsq} onClick={() => edit({ order: [...draft.order.filter((x) => x !== r.id), r.id], ties: draft.ties.filter((x) => x !== r.id) })}>
              <Face id={r.id} photos={photos} />
              {personById[r.id].name}
            </button>
            <Dsq on={r.dsq} name={personById[r.id].name} onClick={() => toggleDsq(r.id)} />
          </li>
        ))}
      </ul>
    </>
  );
}

function TypeScores({ draft, edit, toggleDsq, points, photos }: EntryProps) {
  const { roster } = useEvent();
  const exact = draft.mode === 'exact';
  const players = roster.map((id) => personById[id]);
  const byId = Object.fromEntries(results(draft, points, roster).map((r) => [r.id, r]));
  const [focused, setFocused] = useState<PlayerId | null>(null);
  const inputs = useRef<Record<PlayerId, HTMLInputElement | null>>({});
  const set = (id: PlayerId, text: string) => edit({ scores: { ...draft.scores, [id]: text } });
  // Keeps the keyboard up while tapping the extra keys.
  const hold = (e: { preventDefault(): void }) => e.preventDefault();

  return (
    <>
      <p className="hint">{exact ? 'Type the points each person gets. Leave anyone who didn’t play blank.' : 'Leave anyone who didn’t play blank. Times work too, like 1:23.4'}</p>
      <ul className="entry">
        {players.map((p, i) => {
          const text = draft.scores[p.id] ?? '';
          const bad = text.trim() !== '' && readScore(draft.mode, text) === null;
          const out = draft.dsq.includes(p.id);
          return (
            <li key={p.id} style={tint(p.id)} className={out ? 'is-out' : ''}>
              <Place place={byId[p.id].place} points={byId[p.id].points} />
              <Face id={p.id} photos={photos} />
              <span className="who">{p.name}</span>
              <input
                ref={(el) => {
                  inputs.current[p.id] = el;
                }}
                aria-label={`${p.name}’s ${exact ? 'points' : 'score'}`}
                aria-invalid={bad}
                inputMode="decimal"
                autoComplete="off"
                disabled={out}
                value={text}
                onFocus={() => setFocused(p.id)}
                onBlur={() => setFocused(null)}
                onChange={(e) => set(p.id, e.target.value)}
              />
              <Dsq on={out} name={p.name} onClick={() => toggleDsq(p.id)} />
              {focused === p.id && (
                <span className="keys">
                  <button type="button" onPointerDown={hold} onMouseDown={hold} onClick={() => set(p.id, text.startsWith('-') ? text.slice(1) : `-${text}`)}>
                    + / −
                  </button>
                  {!exact && (
                    <button type="button" onPointerDown={hold} onMouseDown={hold} onClick={() => set(p.id, `${text}:`)}>
                      min : sec
                    </button>
                  )}
                  <button
                    type="button"
                    onPointerDown={hold}
                    onMouseDown={hold}
                    onClick={() => {
                      const next = players.slice(i + 1).find((q) => !draft.dsq.includes(q.id));
                      if (next) inputs.current[next.id]?.focus();
                      else inputs.current[p.id]?.blur();
                    }}
                  >
                    Next
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ───────────────────────── table ─────────────────────────

function Table({ league, photos, closed, change }: { league: League; photos: Photos; closed: boolean; change: Update }) {
  const { roster } = useEvent();
  return (
    <div className="host-body">
      {closed ? <Finished /> : <p className="hint">Tap + or − to change anyone’s score. It shows on the TV straight away.</p>}
      <ol className="entry">
        {standings(league, roster).map((r) => (
          <li key={r.id} style={tint(r.id)}>
            <Place place={r.total ? r.rank : null} points={0} />
            <Face id={r.id} photos={photos} />
            <span className="who">
              {personById[r.id].name}
              <small>{[r.wins > 0 && plural(r.wins, 'win'), r.bonus !== 0 && `${r.bonus > 0 ? '+' : '−'}${Math.abs(r.bonus)} by you`].filter(Boolean).join(', ')}</small>
            </span>
            {!closed && (
              <button className="nudge" aria-label={`Take a point from ${personById[r.id].name}`} disabled={r.total <= 0} onClick={() => change((l) => addBonus(l, r.id, -1))}>
                −
              </button>
            )}
            <b className="total">{r.total}</b>
            {!closed && (
              <button className="nudge" aria-label={`Give ${personById[r.id].name} a point`} onClick={() => change((l) => addBonus(l, r.id, 1))}>
                +
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

// ───────────────────────── TV and setup ─────────────────────────

async function squarePhoto(file: File): Promise<string> {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  await img.decode();
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 400;
  canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 400, 400);
  URL.revokeObjectURL(img.src);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function Setup({
  league,
  photos,
  closed,
  change,
  savePhoto,
  setClosed,
  say,
}: {
  league: League;
  photos: Photos;
  closed: boolean;
  change: Update;
  setClosed: (closed: boolean) => Promise<boolean>;
  savePhoto: (id: PlayerId, image: string) => Promise<boolean>;
  say: (m: string) => void;
}) {
  const event = useEvent();
  const show = (tv: Omit<League['tv'], 'nonce'>) => change((l) => ({ ...l, tv: { ...tv, nonce: Date.now() } }));
  const last = league.games.findLast((g) => g.status === 'done');
  const setPoints = (points: number[]) => change((l) => ({ ...l, points }));

  return (
    <div className="host-body">
      {!closed && (
        <>
          <section className="card">
            <h2>On the TV</h2>
            <button className="wide" onClick={() => show({ scene: 'board' })}>
              Show the table
            </button>
            <button className="wide" disabled={!last} onClick={() => last && show({ scene: 'reveal', gameId: last.id })}>
              Replay the last reveal
            </button>
            <button className="big" disabled={!last} onClick={() => confirm('Crown the champion on the TV now?') && show({ scene: 'champion' })}>
              Crown the champion
            </button>
          </section>

          <section className="card">
            <h2>Points</h2>
            {league.points.map((p, i) => (
              <Stepper key={i} label={ordinal(i + 1)} value={p} onChange={(v) => setPoints(league.points.map((x, j) => (j === i ? v : x)))} />
            ))}
            <p className="hint">Changing these re-scores every round, except any you’ve given their own points.</p>
          </section>
        </>
      )}

      <section className="card">
        <h2>Photos</h2>
        <p className="hint">Tap anyone to take or choose a new photo. Every event shares them.</p>
        <ul className="photos">
          {event.roster
            .map((id) => personById[id])
            .map((p) => (
              <li key={p.id}>
                <label>
                  <Face id={p.id} photos={photos} />
                  {p.name}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      let image: string;
                      try {
                        image = await squarePhoto(file);
                      } catch {
                        return say('That photo couldn’t be opened. Try another.');
                      }
                      if (await savePhoto(p.id, image)) say(`New photo for ${p.name}.`);
                    }}
                  />
                </label>
              </li>
            ))}
        </ul>
      </section>

      <section className="card">
        <h2>Events</h2>
        {EVENTS.map((e) => (
          <p key={e.slug} className="event">
            <b>{e.name}</b>
            <a href={`/${e.slug}`}>TV</a>
            {e.slug === event.slug ? <span>This one</span> : <a href={`/${e.slug}/host`}>Remote</a>}
          </p>
        ))}
        <button
          className="wide"
          onClick={async () => {
            if (closed) {
              if (await setClosed(false)) say(`${event.name} is open again.`);
            } else if (confirm(`Finish ${event.name}? Its scores are kept, and nobody can change them until you open it again.`)) {
              if (await setClosed(true)) say(`${event.name} is finished and locked.`);
            }
          }}
        >
          {closed ? `Open ${event.name} again` : `Finish ${event.name}`}
        </button>
      </section>

      {!closed && (
        <button
          className="quiet danger"
          onClick={async () => {
            if (!confirm(`Delete every ${event.name} round and start again? Photos and other events stay.`)) return;
            if (await change((l) => ({ ...emptyLeague(), points: l.points ?? DEFAULT_POINTS, tv: { scene: 'board', nonce: Date.now() } }))) say('Clean slate.');
          }}
        >
          Start again from zero
        </button>
      )}
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: ReactNode; value: number; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <span>{label}</span>
      <button aria-label={`Fewer points for ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b>{value}</b>
      <button aria-label={`More points for ${label}`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
