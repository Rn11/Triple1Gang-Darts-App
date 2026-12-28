import { useEffect, useState } from 'preact/hooks';
import { SPECIALS, type Special } from '../engine/board';
import type { SpecialTurn } from '../engine/specials';
import { quality, watch } from '../perf';
import { db } from '../store';

let ctx: AudioContext | undefined;
let quiet: ReturnType<typeof setTimeout> | undefined;
const audio = () => {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    // Läuft sonst auch in der Stille weiter und kostet Rechenzeit und Akku. Der längste Ton dauert keine 3 s.
    clearTimeout(quiet);
    quiet = setTimeout(() => void ctx!.suspend(), 5000);
    return ctx;
  } catch {
    return;
  }
};
const tone = (f: number, at: number, len: number, type: OscillatorType = 'triangle', vol = 0.25, to = f) => {
  const c = audio();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + len);
};
const noise = (at: number, len: number, freq: number, vol = 0.5) => {
  const c = audio();
  if (!c) return;
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const s = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  s.buffer = b;
  f.type = 'bandpass';
  f.frequency.value = freq;
  g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination);
  s.start(c.currentTime + at);
};

const crunch = () => [0, 0.09, 0.2, 0.27, 0.42].forEach((t) => noise(t, 0.09, 2500 + Math.random() * 2500, 0.9));
/** Martinshorn: a und d im Wechsel */
const siren = (n: number) => Array.from({ length: n * 2 }, (_, i) => tone(i % 2 ? 587 : 440, i * 0.27, 0.27, 'square', 0.1));
/** Aufsteigende Blubberblasen */
const bubbles = (n: number, f: number) => Array.from({ length: n }, (_, i) => tone(f * (1 + Math.random()), i * 0.09, 0.1, 'sine', 0.3, f * 3));
const SOUNDS: Record<SpecialTurn['kind'], () => void> = {
  Chips: crunch,
  Flips: () => [0, 0.14, 0.3].forEach((t) => noise(t, 0.12, 1100, 0.9)),
  Zwiebelringe: () => { crunch(); tone(500, 0.5, 0.35, 'sine', 0.2, 900); },
  'Leere Tüte': () => { noise(0, 0.5, 5000, 0.4); [392, 370, 349, 262].forEach((f, i) => tone(f, 0.4 + i * 0.22, i === 3 ? 0.7 : 0.2, 'sawtooth', 0.1)); },
  Tonne: () => { tone(110, 0, 0.7, 'sine', 0.8, 35); noise(0, 0.25, 300, 1); tone(82, 0.35, 0.6, 'sine', 0.5, 35); },
  Jackpot: () => Array.from({ length: 14 }, (_, i) => tone([988, 1319, 1568][i % 3], i * 0.07, 0.18, 'square', 0.08)),
  Shanghai: () => { tone(98, 0, 1.6, 'sine', 0.7, 92); noise(0, 0.6, 900, 0.5); [587, 659, 784, 880, 1175].forEach((f, i) => tone(f, 0.35 + i * 0.1, 0.25)); },
  Notruf: () => siren(3),
  'Super-Notruf': () => { siren(5); tone(70, 0, 2.6, 'sawtooth', 0.12, 140); },
  Littler: () => { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, i === 6 ? 0.9 : 0.16, 'square', 0.12)); noise(0.75, 0.9, 1800, 0.4); },
  'Kein Littler': () => { noise(0.28, 0.2, 250, 1); [233, 220, 208, 196].forEach((f, i) => tone(f, 0.4 + i * 0.28, i === 3 ? 0.9 : 0.26, 'sawtooth', 0.14, i === 3 ? 150 : f)); },
  'Big Fish': () => { bubbles(9, 180); [131, 165, 196, 262, 196, 262, 330].forEach((f, i) => tone(f, 0.5 + i * 0.16, i === 6 ? 1.2 : 0.2, 'sawtooth', 0.14)); tone(55, 0, 1.6, 'sine', 0.6, 110); },
  'Little Fish': () => { bubbles(12, 520); [784, 988, 1175].forEach((f, i) => tone(f, 0.75 + i * 0.1, 0.25)); },
  '106': () => { tone(300, 0, 0.5, 'sine', 0.3, 1500); tone(1500, 0.5, 0.4, 'sine', 0.3, 250); noise(0.92, 0.2, 400, 1); [392, 392, 523].forEach((f, i) => tone(f, 1.1 + i * 0.16, i === 2 ? 0.9 : 0.12, 'square', 0.12)); },
  Schnapszahl: () => [0, 0.05, 0.5, 0.55].forEach((t, i) => tone(i % 2 ? 3140 : 2350, t, 0.45, 'sine', 0.2)),
  '180': () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.12, i === 3 ? 0.8 : 0.18, 'square', 0.12)),
};
const DART_SOUNDS: Record<Special, () => void> = {
  bounce: () => { tone(900, 0, 0.08); tone(600, 0.12, 0.07); tone(700, 0.22, 0.05); },
  robin: () => { noise(0, 0.05, 3000); [660, 880, 1320].forEach((f, i) => tone(f, 0.1 + i * 0.09, 0.25)); },
  oops: () => tone(300, 0, 0.35, 'sine', 0.3, 700),
  curse: () => tone(180, 0, 0.45, 'square', 0.15),
  wood: () => { noise(0, 0.06, 500, 1); tone(190, 0, 0.09, 'triangle', 0.6, 140); },
  hole: () => tone(700, 0, 0.5, 'sine', 0.3, 90),
  trick: () => [523, 784, 659, 1047].forEach((f, i) => tone(f, i * 0.08, 0.15)),
};

/** Mit `after` wird eine laufende Ansage nicht abgebrochen, sondern abgewartet. */
const say = (t: string, after = false) => {
  if (window.T1G) return window.T1G.say(t, after); // Android-WebViews haben kein speechSynthesis
  try {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'de-DE';
    if (!after) speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* Sprachausgabe gibt es nicht überall */ }
};

const BLUE = <><path d="M8 26V16a10 10 0 0 1 20 0v10Z" fill="#2f7bff" /><path d="M13 22v-6a5 5 0 0 1 4-5" stroke="#cfe2ff" stroke-width="2.5" fill="none" /><path d="M4 27h28v5H4Z" fill="#3a3632" /></>;
const FISH = (body: string, belly: string) => <><path d="M25 18l10-9v18Z" fill={body} /><path d="M1 19C5 9 20 7 28 18 20 29 5 29 1 19Z" fill={body} /><path d="M3 21c5 7 16 7 22-1-7 3-15 4-22 1Z" fill={belly} /><path d="M13 10l8-5 1 8Z" fill={body} /><circle cx="8" cy="16" r="2.4" fill="#fff" /><circle cx="7.5" cy="16" r="1.2" fill="#171614" /></>;
const LOOK: Partial<Record<SpecialTurn['kind'], string>> = {
  Shanghai: 'shanghai', Notruf: 'notruf', 'Super-Notruf': 'notruf super', Littler: 'littler', 'Kein Littler': 'nope',
  'Big Fish': 'fish big', 'Little Fish': 'fish', '106': 'gag',
};
const SHAPES: Record<string, preact.JSX.Element> = {
  Chips: <><path d="M4 22C2 10 16 2 27 6s9 18-2 23S6 32 4 22Z" fill="#eebc4a" /><path d="M9 21c1-7 8-11 15-9" stroke="#c48a22" stroke-width="2" fill="none" /></>,
  Flips: <path d="M6 24c-5-7 1-13 7-12 1-8 12-9 13-1 8 0 9 10 2 12-2 8-11 7-13 3-3 2-7 1-9-2Z" fill="#e3a860" stroke="#b97830" stroke-width="1.5" />,
  Zwiebelringe: <><ellipse cx="18" cy="18" rx="12" ry="10" fill="none" stroke="#c57d2c" stroke-width="8" /><ellipse cx="18" cy="17" rx="12" ry="10" fill="none" stroke="#e9ab55" stroke-width="4" /></>,
  'Leere Tüte': <><path d="M8 5h20l-2 26H10Z" fill="#c8362e" /><path d="M8 5l4 4 3-4 3 4 3-4 3 4 4-4" fill="#e8d9b5" /><circle cx="18" cy="20" r="5" fill="#e8d9b5" /></>,
  Tonne: <><path d="M9 4h18c4 9 4 19 0 28H9C5 23 5 13 9 4Z" fill="#9b6236" /><path d="M7 11h22M7 25h22" stroke="#3a3632" stroke-width="3" /></>,
  Jackpot: <><circle cx="18" cy="18" r="14" fill="#e6b93c" /><text x="18" y="25" text-anchor="middle" font-size="20" font-weight="700" fill="#8d6411">7</text></>,
  Shanghai: <><path d="M18 1v5M18 30v5" stroke="#ffe08a" stroke-width="2" /><ellipse cx="18" cy="18" rx="14" ry="11" fill="#d5301f" /><path d="M12 8q-5 10 0 20M24 8q5 10 0 20M18 7v22" stroke="#ffb347" stroke-width="1.5" fill="none" /><path d="M12 6h12M12 30h12" stroke="#ffe08a" stroke-width="3" /></>,
  Notruf: BLUE,
  'Super-Notruf': BLUE,
  Littler: <><path d="M5 14c4-9 22-9 26 0l-11 19h-4Z" fill="#e3b06a" /><path d="M7 13c5-6 17-6 22 0-5 5-17 5-22 0Z" fill="#8a4a24" /><path d="M9 13q3-5 6-1t6-1 6 1" stroke="#5fa83a" stroke-width="3" fill="none" /><circle cx="13" cy="10" r="2" fill="#d8392b" /><circle cx="22" cy="9" r="2" fill="#d8392b" /></>,
  'Kein Littler': <path d="M7 7l22 22M29 7L7 29" stroke="#c8362e" stroke-width="8" stroke-linecap="round" />,
  'Big Fish': FISH('#3f8fc4', '#cfe6f2'),
  'Little Fish': FISH('#f08a2c', '#ffe0b0'),
  '106': <><circle cx="18" cy="18" r="17" fill="#171614" stroke="#ff5fb0" stroke-width="2" /><text x="18" y="24" text-anchor="middle" font-size="17" font-weight="700" fill="#ffe14a">106</text></>,
  Schnapszahl: <><path d="M9 6h18l-3 25H12Z" fill="#dfeef2" opacity=".55" /><path d="M10 14h16l-2 15H12Z" fill="#e6a93c" /><path d="M9 6h18l-3 25H12Z" fill="none" stroke="#f5efe2" stroke-width="2" /></>,
  '180': <path d="M18 3l4 10 11 1-8 7 3 11-10-6-10 6 3-11-8-7 11-1Z" fill="#c8362e" />,
};

type Show = { key: number; title: string; kind?: SpecialTurn['kind'] };
let show: (s: Show) => void = () => undefined;

let queued: ReturnType<typeof setTimeout> | undefined;
export function celebrate(t: SpecialTurn, wait = 0) {
  clearTimeout(queued);
  if (wait) {
    queued = setTimeout(() => celebrate(t), wait);
    return;
  }
  if (db.settings.effects) show({ key: Date.now(), title: t.name, kind: t.kind });
  if (db.settings.sound) SOUNDS[t.kind]();
  if (db.settings.voice) say(t.name);
}
/** Sagt den Gewinner an, nach der Ansage des Siegwurfs. */
export function announce(name: string, match: boolean) {
  clearTimeout(queued); // eine Schnapszahl von vorher käme sonst dazwischen
  if (db.settings.voice) say(match ? `${name} gewinnt das Match` : `Leg für ${name}`, true);
}
export function dartEffect(x: Special) {
  if (db.settings.effects) show({ key: Date.now(), title: SPECIALS[x] });
  if (db.settings.sound) DART_SOUNDS[x]();
}

/** Triple 0: kurz und klein, das kommt oft vor */
export function blankEffect() {
  if (db.settings.effects) show({ key: Date.now(), title: 'Triple 0' });
  if (db.settings.sound) [330, 262, 196].forEach((f, i) => tone(f, i * 0.13, 0.16, 'sine', 0.25));
}

export function Effects() {
  const [s, set] = useState<Show>();
  const [, redraw] = useState(0);
  show = set;
  useEffect(() => {
    if (!s) return;
    const stop = s.kind ? watch(() => redraw((n) => n + 1)) : undefined;
    const t = setTimeout(() => set(undefined), s.kind ? (LOOK[s.kind] ? 3200 : 2600) : 1100);
    return () => { clearTimeout(t); stop?.(); };
  }, [s]);
  if (!s) return null;
  return (
    <div class={`fx ${s.kind ? LOOK[s.kind] ?? '' : 'small'}`} key={s.key} role="status">
      {quality.level > 1 && (s.kind === 'Shanghai' || s.kind === 'Littler') && <svg class="beam" viewBox="-100 -100 200 200">{Array.from({ length: 10 }, (_, i) => <path key={i} d="M0 0L-16 -100H16Z" transform={`rotate(${i * 36})`} />)}</svg>}
      {s.kind && Array.from({ length: [10, 24, 44][quality.level] }, (_, i) => (
        <svg key={i} class="bit" viewBox="0 0 36 36" style={{
          left: `${(i * 37) % 100}%`, '--y': `${(i * 41) % 92}vh`, width: 34 + ((i * 13) % 40), animationDelay: `${((i * 29) % 90) / 100}s`,
          '--spin': `${((i * 97) % 720) - 360}deg`,
        }}>{SHAPES[s.kind!]}</svg>
      ))}
      {s.kind === 'Big Fish' && <svg class="whopper" viewBox="0 0 36 36">{SHAPES['Big Fish']}</svg>}
      <strong>{s.title}</strong>
    </div>
  );
}
