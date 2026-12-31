'use client';

// Keeps every screen on the same league. With Supabase configured, each event's
// league is a row of boxing_day.state; without it, this is a demo that stays in
// this browser (its tabs still talk to each other).

import { createClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PlayerId } from './events';
import { emptyLeague, type League } from './game';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export type Photos = Record<PlayerId, string>;
interface Snapshot {
  version: number;
  photosVersion: number;
  /** Finished: the database refuses changes. */
  closed: boolean;
  league: League;
}
interface Backend {
  load(): Promise<Snapshot>;
  photos(): Promise<Photos>;
  /** Resolves to null, or to why it was refused. */
  checkPin(pin: string): Promise<string | null>;
  save(pin: string, version: number, league: League): Promise<string | null>;
  savePhoto(pin: string, player: PlayerId, image: string): Promise<string | null>;
  setClosed(pin: string, closed: boolean): Promise<string | null>;
  watch(changed: () => void): () => void;
}

/** The database answered, but it isn't set up for this version of the app. */
class SetupError extends Error {}

// Schema not exposed, no such row, column, table or function.
const SETUP_CODES = ['PGRST106', 'PGRST116', 'PGRST202', 'PGRST205', '42703', '42P01', '42883'];
const failure = (e: { message: string; code?: string }) => (SETUP_CODES.includes(e.code ?? '') ? new SetupError(e.message) : new Error(e.message));

/** Fills in anything an older or empty row is missing. */
const asLeague = (data: Partial<League> | null): League => ({ ...emptyLeague(), ...(data ?? {}) });

const connect = (url: string, key: string) => createClient(url, key, { db: { schema: 'boxing_day' }, auth: { persistSession: false } });

function supabaseBackend(client: ReturnType<typeof connect>, event: string): Backend {
  const call = async (fn: string, args: object): Promise<string | null> => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw failure(error);
    return (data as { error?: string } | null)?.error ?? null;
  };
  return {
    async load() {
      const { data, error } = await client.from('state').select('version, photos_version, closed, data').eq('slug', event).single();
      if (error) throw failure(error);
      return { version: data.version, photosVersion: data.photos_version, closed: data.closed, league: asLeague(data.data) };
    },
    async photos() {
      const { data, error } = await client.from('photos').select('player, image');
      if (error) throw failure(error);
      return Object.fromEntries(data.map((r) => [r.player, r.image]));
    },
    async checkPin(pin) {
      const { data, error } = await client.rpc('check_pin', { p_pin: pin });
      if (error) throw failure(error);
      return data as string | null;
    },
    save: (pin, version, league) => call('save_state', { p_pin: pin, p_version: version, p_data: league, p_event: event }),
    savePhoto: (pin, player, image) => call('save_photo', { p_pin: pin, p_player: player, p_image: image }),
    setClosed: (pin, closed) => call('set_closed', { p_pin: pin, p_event: event, p_closed: closed }),
    watch(changed) {
      const channel = client
        .channel(`event-${event}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'boxing_day', table: 'state', filter: `slug=eq.${event}` }, changed)
        .subscribe();
      return () => void client.removeChannel(channel);
    },
  };
}

function demoBackend(event: string): Backend {
  const stateKey = `bd:state:${event}`;
  const read = <T>(k: string, fallback: T): T => JSON.parse(localStorage.getItem(k) ?? 'null') ?? fallback;
  const load = (): Snapshot => {
    const s = read<Partial<Snapshot>>(stateKey, {});
    return { version: s.version ?? 0, photosVersion: s.photosVersion ?? 0, closed: s.closed ?? false, league: asLeague(s.league ?? null) };
  };
  const write = (s: Snapshot) => localStorage.setItem(stateKey, JSON.stringify(s));
  return {
    load: async () => load(),
    photos: async () => read<Photos>('bd:photos', {}),
    checkPin: async () => null,
    async save(_pin, version, league) {
      const now = load();
      if (now.closed) return 'closed';
      if (now.version !== version) return 'conflict';
      write({ ...now, version: version + 1, league });
      return null;
    },
    async savePhoto(_pin, player, image) {
      localStorage.setItem('bd:photos', JSON.stringify({ ...read<Photos>('bd:photos', {}), [player]: image }));
      const now = load();
      write({ ...now, photosVersion: now.photosVersion + 1 });
      return null;
    },
    async setClosed(_pin, closed) {
      const now = load();
      write({ ...now, closed, version: now.version + 1 });
      return null;
    },
    watch(changed) {
      window.addEventListener('storage', changed);
      return () => window.removeEventListener('storage', changed);
    },
  };
}

export const isDemo = !url || !key;
let client: ReturnType<typeof connect> | undefined;
const backends: Record<string, Backend> = {};
const backend = (event: string) => (backends[event] ??= url && key ? supabaseBackend((client ??= connect(url, key)), event) : demoBackend(event));

export const checkPin = (event: string, pin: string) => backend(event).checkPin(pin);

export const REFUSED: Record<string, string> = {
  pin: 'That PIN isn’t right.',
  locked: 'Too many wrong PINs. Try again in a minute.',
  data: 'That couldn’t be saved.',
  closed: 'This event is finished, so its scores are locked.',
  event: 'The database doesn’t know this event yet. Run supabase/setup.sql again.',
  conflict: 'Another phone keeps changing things. Try again.',
};

export const TROUBLE = {
  offline: 'Can’t reach the scores. Trying again…',
  setup: 'The database needs updating for this event. Run supabase/setup.sql.',
};

export type Trouble = 'offline' | 'setup' | null;

export function useLeague(event: string) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [photos, setPhotos] = useState<Photos>({});
  const [trouble, setTrouble] = useState<Trouble>(null);
  const latest = useRef<Snapshot | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const refresh = useCallback(async () => {
    try {
      const next = await backend(event).load();
      setTrouble(null);
      const now = latest.current;
      // An older answer can arrive after a newer one. Ignore it.
      if (now && (next.version < now.version || next.photosVersion < now.photosVersion)) return;
      if (now && next.version === now.version && next.photosVersion === now.photosVersion) return;
      latest.current = next;
      setSnapshot(next);
    } catch (e) {
      setTrouble(e instanceof SetupError ? 'setup' : 'offline');
    }
  }, [event]);

  useEffect(() => {
    void refresh();
    const stop = backend(event).watch(() => void refresh());
    // Live updates do the work; this catches up if they drop out.
    const timer = setInterval(() => void refresh(), 4000);
    const wake = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', wake);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [event, refresh]);

  const photosVersion = snapshot?.photosVersion;
  useEffect(() => {
    if (photosVersion === undefined) return;
    let current = true;
    let retry: ReturnType<typeof setTimeout>;
    const get = () =>
      backend(event)
        .photos()
        .then((p) => current && setPhotos(p))
        .catch(() => {
          if (current) retry = setTimeout(get, 3000);
        });
    void get();
    return () => {
      current = false;
      clearTimeout(retry);
    };
  }, [event, photosVersion]);

  /** Applies a change to the newest league, retrying if another phone got in first. */
  const updateNow = useCallback(
    async (pin: string, change: (league: League) => League): Promise<void> => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const base = attempt === 0 && latest.current ? latest.current : await backend(event).load();
        const league = change(base.league);
        const refused = await backend(event).save(pin, base.version, league);
        if (!refused) {
          const next = { ...base, version: base.version + 1, league };
          if (!latest.current || next.version > latest.current.version) {
            latest.current = next;
            setSnapshot(next);
          }
          return;
        }
        if (refused !== 'conflict') throw new Error(REFUSED[refused] ?? refused);
      }
      throw new Error(REFUSED.conflict);
    },
    [event],
  );

  /** One change at a time, so quick taps all count. */
  const update = useCallback(
    (pin: string, change: (league: League) => League): Promise<void> => {
      const run = queue.current.then(() => updateNow(pin, change));
      queue.current = run.catch(() => {});
      return run;
    },
    [updateNow],
  );

  const savePhoto = useCallback(
    async (pin: string, player: PlayerId, image: string) => {
      const refused = await backend(event).savePhoto(pin, player, image);
      if (refused) throw new Error(REFUSED[refused] ?? refused);
      await refresh();
    },
    [event, refresh],
  );

  const setClosed = useCallback(
    async (pin: string, closed: boolean) => {
      const refused = await backend(event).setClosed(pin, closed);
      if (refused) throw new Error(REFUSED[refused] ?? refused);
      await refresh();
    },
    [event, refresh],
  );

  return { league: snapshot?.league ?? null, closed: snapshot?.closed ?? false, photos, trouble, update, savePhoto, setClosed };
}
