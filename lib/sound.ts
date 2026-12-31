// Every sound is made here, so there are no audio files to load. Browsers keep
// quiet until somebody clicks: unlock() is called from the TV's start button.

import type { Theme } from './events';

let ctx: AudioContext | null = null;

export function unlock() {
  ctx ??= new AudioContext();
  void ctx.resume();
}

function tone(freq: number, at: number, length: number, gain: number, type: OscillatorType = 'sine') {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  vol.gain.setValueAtTime(0, t);
  vol.gain.linearRampToValueAtTime(gain, t + 0.008);
  vol.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(vol).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length);
}

function hit(at: number, gain: number, cutoff: number, length = 0.09) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const vol = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  vol.gain.value = gain;
  source.connect(filter).connect(vol).connect(ctx.destination);
  source.start(t);
}

/** Something is starting: a ringside bell, or Big Ben. */
export function start(theme: Theme) {
  if (theme === 'boxing') return bell();
  [415.3, 370, 329.6, 246.9].forEach((f, i) => chime(f, i * 0.42));
}

function chime(freq: number, at: number, length = 2.2) {
  for (const [ratio, gain] of [
    [0.5, 0.1],
    [1, 0.2],
    [2.01, 0.1],
    [3.02, 0.05],
    [4.2, 0.03],
  ])
    tone(freq * ratio, at, length, gain);
}

/** One second closer to midnight. */
export function tick() {
  tone(880, 0, 0.12, 0.25, 'triangle');
}

/** Midnight: the bong, then the first lines of Auld Lang Syne. */
export function midnight() {
  chime(164.8, 0, 4);
  const [C, F, G, A, D] = [261.6, 349.2, 392, 440, 587.3];
  const C5 = 523.3;
  const tune: [number, number][] = [
    [C, 1],
    [F, 1.5],
    [F, 0.5],
    [F, 1],
    [A, 1],
    [G, 1.5],
    [F, 0.5],
    [G, 1],
    [A, 1],
    [F, 1.5],
    [F, 0.5],
    [A, 1],
    [C5, 1],
    [D, 3],
  ];
  let at = 2;
  for (const [f, beats] of tune) {
    tone(f, at, beats * 0.62 + 0.15, 0.14, 'triangle');
    tone(f / 2, at, beats * 0.62 + 0.15, 0.1, 'sine');
    at += beats * 0.62;
  }
}

/** Ding ding ding. */
export function bell(times = 3) {
  for (let i = 0; i < times; i++) {
    for (const [ratio, gain] of [
      [1, 0.22],
      [2.4, 0.13],
      [3.9, 0.08],
      [5.4, 0.04],
    ])
      tone(620 * ratio, i * 0.27, 1.5, gain);
  }
}

export function drumroll(seconds: number) {
  const beats = Math.floor(seconds / 0.045);
  for (let i = 0; i < beats; i++) hit(i * 0.045, 0.12 + 0.4 * (i / beats), 1500);
}

export function pop(step: number) {
  hit(0, 0.7, 320, 0.2);
  tone(330 * 2 ** (step / 6), 0.02, 0.35, 0.16, 'triangle');
}

export function thud() {
  hit(0, 1.2, 170, 0.35);
  tone(70, 0, 0.4, 0.4);
}

export function fanfare() {
  const notes: [number, number, number][] = [
    [392, 0, 0.16],
    [523, 0.16, 0.16],
    [659, 0.32, 0.16],
    [784, 0.48, 0.34],
    [659, 0.82, 0.16],
    [784, 0.98, 1.3],
  ];
  for (const [f, at, length] of notes) {
    tone(f, at, length + 0.1, 0.12, 'sawtooth');
    tone(f / 2, at, length + 0.1, 0.12, 'triangle');
    tone(f * 1.26, at, length + 0.1, 0.05, 'sawtooth');
  }
  hit(0, 0.6, 7000, 0.5);
  hit(0.98, 0.8, 8000, 1.2);
}
