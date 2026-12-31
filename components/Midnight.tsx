'use client';

import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import * as sound from '@/lib/sound';

/** How long "Happy New Year" stays up before the table comes back. */
const PARTY_SECONDS = 25;

/** Whole seconds until `to`, in this screen's own time zone. Negative once it has passed. */
export function useCountdown(to?: string): number | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!to) return;
    const target = new Date(to).getTime();
    const read = () => setLeft(Math.ceil((target - Date.now()) / 1000));
    read();
    const timer = setInterval(read, 200);
    return () => clearInterval(timer);
  }, [to]);
  return left;
}

export const isMidnight = (left: number | null) => left !== null && left <= 10 && left > -PARTY_SECONDS;

export function Clock({ left, year }: { left: number; year: number }) {
  if (left <= 0) return <p className="clock is-new">Happy {year}!</p>;
  // Only worth a clock on the night itself.
  if (left > 24 * 3600) return null;
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60];
  return (
    <p className="clock" role="timer">
      <b>{h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`}</b> to midnight
    </p>
  );
}

/** Takes over the TV for the last ten seconds, whatever else is on it. */
export function Midnight({ left, year, celebrate }: { left: number; year: number; celebrate: () => void }) {
  const over = left <= 0;

  useEffect(() => {
    if (left > 0) sound.tick();
  }, [left]);

  useEffect(() => {
    if (!over) return;
    sound.midnight();
    celebrate();
    const party = setInterval(celebrate, 900);
    return () => clearInterval(party);
  }, [over, celebrate]);

  return (
    <motion.div className="stage midnight" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ y: '-100%' }}>
      <div className="rays" aria-hidden="true" />
      {over ? (
        <motion.h2 key="new" className="midnight-new" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 11 }}>
          Happy New Year <span>{year}</span>
        </motion.h2>
      ) : (
        <motion.p
          key={left}
          className="midnight-count"
          initial={{ scale: 2.2, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        >
          {left}
        </motion.p>
      )}
    </motion.div>
  );
}
