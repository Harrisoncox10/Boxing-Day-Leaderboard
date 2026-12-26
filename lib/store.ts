'use client';

// Keeps every screen on the same league. With Supabase configured, the league
// lives in boxing_day.state; without it, this is a demo that stays in this
// browser (its tabs still talk to each other).

import { createClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyLeague, type League, type PlayerId } from './game';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export type Photos = Record<PlayerId, string>;
interface Snapshot {
  version: number;
  photosVersion: number;
  league: League;
}
interface Backend {
  load(): Promise<Snapshot>;
  photos(): Promise<Photos>;
  /** Resolves to null, or to why it was refused. */
  checkPin(pin: string): Promise<string | null>;
  save(pin: string, version: number, league: League): Promise<string | null>;
  savePhoto(pin: string, player: PlayerId, image: string): Promise<string | null>;
  watch(changed: () => void): () => void;
}

/** Fills in anything an older or empty row is missing. */
const asLeague = (data: Partial<League> | null): League => ({ ...emptyLeague(), ...(data ?? {}) });

function supabaseBackend(url: string, key: string): Backend {
  const client = createClient(url, key, { db: { schema: 'boxing_day' }, auth: { persistSession: false } });
  const call = async (fn: string, args: object): Promise<string | null> => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return (data as { error?: string } | null)?.error ?? null;
  };
  return {
    async load() {
      const { data, error } = await client.from('state').select('version, photos_version, data').eq('id', 1).single();
      if (error) throw new Error(error.message);
      return { version: data.version, photosVersion: data.photos_version, league: asLeague(data.data) };
    },
    async photos() {
      const { data, error } = await client.from('photos').select('player, image');
      if (error) throw new Error(error.message);
      return Object.fromEntries(data.map((r) => [r.player, r.image]));
    },
    async checkPin(pin) {
      const { data, error } = await client.rpc('check_pin', { p_pin: pin });
      if (error) throw new Error(error.message);
      return data as string | null;
    },
    save: (pin, version, league) => call('save_state', { p_pin: pin, p_version: version, p_data: league }),
    savePhoto: (pin, player, image) => call('save_photo', { p_pin: pin, p_player: player, p_image: image }),
    watch(changed) {
      const channel = client
        .channel('boxing-day')
        .on('postgres_changes', { event: 'UPDATE', schema: 'boxing_day', table: 'state' }, changed)
        .subscribe();
      return () => void client.removeChannel(channel);
    },
  };
}

function demoBackend(): Backend {
  const read = <T,>(k: string, fallback: T): T => JSON.parse(localStorage.getItem(k) ?? 'null') ?? fallback;
  const load = (): Snapshot => {
    const s = read<Partial<Snapshot>>('bd:state', {});
    return { version: s.version ?? 0, photosVersion: s.photosVersion ?? 0, league: asLeague(s.league ?? null) };
  };
  const write = (s: Snapshot) => localStorage.setItem('bd:state', JSON.stringify(s));
  return {
    load: async () => load(),
    photos: async () => read<Photos>('bd:photos', {}),
    checkPin: async () => null,
    async save(_pin, version, league) {
      const now = load();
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
    watch(changed) {
      window.addEventListener('storage', changed);
      return () => window.removeEventListener('storage', changed);
    },
  };
}

export const isDemo = !url || !key;
let shared: Backend | null = null;
const backend = () => (shared ??= url && key ? supabaseBackend(url, key) : demoBackend());

export const checkPin = (pin: string) => backend().checkPin(pin);

export const REFUSED: Record<string, string> = {
  pin: 'That PIN isn’t right.',
  locked: 'Too many wrong PINs. Try again in a minute.',
  data: 'That couldn’t be saved.',
  conflict: 'Another phone keeps changing things. Try again.',
};

export function useLeague() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [photos, setPhotos] = useState<Photos>({});
  const [offline, setOffline] = useState(false);
  const latest = useRef<Snapshot | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const refresh = useCallback(async () => {
    try {
      const next = await backend().load();
      setOffline(false);
      const now = latest.current;
      // An older answer can arrive after a newer one. Ignore it.
      if (now && (next.version < now.version || next.photosVersion < now.photosVersion)) return;
      if (now && next.version === now.version && next.photosVersion === now.photosVersion) return;
      latest.current = next;
      setSnapshot(next);
    } catch {
      setOffline(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const stop = backend().watch(() => void refresh());
    // Live updates do the work; this catches up if they drop out.
    const timer = setInterval(() => void refresh(), 4000);
    const wake = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', wake);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [refresh]);

  const photosVersion = snapshot?.photosVersion;
  useEffect(() => {
    if (photosVersion === undefined) return;
    let current = true;
    let retry: ReturnType<typeof setTimeout>;
    const get = () =>
      backend()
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
  }, [photosVersion]);

  /** Applies a change to the newest league, retrying if another phone got in first. */
  const updateNow = useCallback(
    async (pin: string, change: (league: League) => League): Promise<void> => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const base = attempt === 0 && latest.current ? latest.current : await backend().load();
        const league = change(base.league);
        const refused = await backend().save(pin, base.version, league);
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
    [],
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
      const refused = await backend().savePhoto(pin, player, image);
      if (refused) throw new Error(REFUSED[refused] ?? refused);
      await refresh();
    },
    [refresh],
  );

  return { league: snapshot?.league ?? null, photos, offline, update, savePhoto };
}
