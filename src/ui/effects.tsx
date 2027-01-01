import { useEffect, useState } from 'preact/hooks';
import { SPECIALS, dartLabel, type Dart, type PICKABLE, type Special } from '../engine/board';
import { finishTier, type SpecialTurn } from '../engine/specials';
import type { TurnView } from '../engine/types';
import { quality, watch } from '../perf';
import { db } from '../store';
import { ART } from './art';
import hornMp3 from './party-horn.mp3?inline';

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

/** Partytröte für Meilensteine. Erst beim Abspielen entpackt, damit sie sonst keinen Speicher belegt. */
export async function partyHorn() {
  const c = db.settings.sound ? audio() : undefined;
  if (!c) return;
  try {
    const raw = atob(hornMp3.slice(hornMp3.indexOf(',') + 1));
    const s = c.createBufferSource();
    const g = c.createGain();
    s.buffer = await c.decodeAudioData(Uint8Array.from(raw, (x) => x.charCodeAt(0)).buffer);
    g.gain.value = 0.6; // die Datei ist laut, die anderen Töne sind leiser
    s.connect(g).connect(c.destination);
    s.start();
  } catch { /* ohne Ton geht es auch */ }
}

const crunch = () => [0, 0.09, 0.2, 0.27, 0.42].forEach((t) => noise(t, 0.09, 2500 + Math.random() * 2500, 0.9));
/** Martinshorn: a und d im Wechsel */
const siren = (n: number) => Array.from({ length: n * 2 }, (_, i) => tone(i % 2 ? 587 : 440, i * 0.27, 0.27, 'square', 0.1));
/** Aufsteigende Blubberblasen */
const bubbles = (n: number, f: number) => Array.from({ length: n }, (_, i) => tone(f * (1 + Math.random()), i * 0.09, 0.1, 'sine', 0.3, f * 3));
const gangSound = (f: number) => {
  [0, 0.22, 0.44].forEach((t) => { noise(t, 0.1, 350, 1); tone(110, t, 0.2, 'sine', 0.8, 40); });
  [0.75, 0.93, 1.02, 1.2].forEach((t, i) => [1, 1.26, 1.5].forEach((k) => tone(f * k * (i === 3 ? 1.33 : 1), t, i === 3 ? 1 : 0.1, 'sawtooth', 0.08)));
};
type Kind = SpecialTurn['kind'] | 'Check';
/** Eine Robbe bellt: kurz hoch, dann rau nach unten */
const bark = (t: number) => { tone(430, t, 0.08, 'sawtooth', 0.2, 720); tone(720, t + 0.06, 0.18, 'sawtooth', 0.22, 290); noise(t + 0.02, 0.2, 1000, 0.6); };
const chime = (n: number) => [523, 659, 784, 1047, 1319, 1568].slice(0, n).forEach((f, i) => tone(f, i * 0.1, i === n - 1 ? 0.7 : 0.16, 'triangle', 0.25));
const SOUNDS: Record<Kind, () => void> = {
  Check: () => chime(2),
  Polizei: () => { siren(4); tone(90, 0.4, 1.8, 'sawtooth', 0.12, 190); },
  ERROR: () => { [0, 0.12, 0.2, 0.5, 0.56].forEach((t) => noise(t, 0.06, 900 + Math.random() * 4000, 0.7)); [220, 220, 147].forEach((f, i) => tone(f, 0.1 + i * 0.3, i === 2 ? 0.8 : 0.2, 'square', 0.12)); },
  'Schnapszahl-Wurf': () => { [0.45, 0.5, 1, 1.05].forEach((t, i) => tone(i % 2 ? 3140 : 2350, t, 0.5, 'sine', 0.2)); [392, 494, 587, 784].forEach((f, i) => tone(f, 1.1 + i * 0.12, 0.3, 'square', 0.08)); },
  'Taktische Null': () => [0, 0.8, 1.6].forEach((t) => tone(1250, t, 0.7, 'sine', 0.22, 1180)),
  'Tops-Tops': () => { [0, 0.22].forEach((t) => { noise(t, 0.08, 500, 1); tone(150, t, 0.15, 'sine', 0.7, 60); }); [784, 784, 1047].forEach((f, i) => tone(f, 0.45 + i * 0.14, i === 2 ? 0.8 : 0.12, 'square', 0.1)); },
  'Triple-Double': () => { noise(0, 0.2, 1500, 0.6); [330, 415, 494, 659, 831].forEach((f, i) => tone(f, 0.1 + i * 0.1, i === 4 ? 0.8 : 0.16, 'square', 0.1)); },
  'Bullseye-Finish': () => { tone(1400, 0, 0.35, 'sine', 0.25, 300); noise(0.34, 0.12, 400, 1); [523, 784, 1047].forEach((f, i) => tone(f, 0.45 + i * 0.12, i === 2 ? 0.8 : 0.16, 'triangle', 0.3)); },
  'Double-Double': () => { [0, 0.24].forEach((t) => { noise(t, 0.08, 700, 1); tone(180, t, 0.14, 'sine', 0.7, 70); }); [587, 587, 740, 880].forEach((f, i) => tone(f, 0.5 + i * 0.11, i === 3 ? 0.8 : 0.12, 'square', 0.1)); },
  // Drei Einschläge, dann hupt die Gang
  'TRIPLE 1 GANG': () => gangSound(196),
  'TRIPLE 5 GANG': () => gangSound(262),
  Ansage: () => [784, 1047].forEach((f, i) => tone(f, i * 0.12, 0.25)),
  Straße: () => [523, 587, 659].forEach((f, i) => tone(f, i * 0.2, i === 2 ? 0.6 : 0.18, 'square', 0.1)),
  ÖLF: () => [0, 0.32, 0.95, 1.27, 1.6].forEach(bark),
  Fabi: () => { [196, 233, 277, 330].forEach((f, i) => tone(f, i * 0.28, 0.3, 'triangle', 0.3)); tone(415, 1.2, 0.9, 'sine', 0.25, 660); },
  Casino: () => { Array.from({ length: 24 }, (_, i) => tone([988, 1319, 1568, 1976][i % 4], i * 0.07, 0.2, 'square', 0.07)); [0, 0.25, 0.5].forEach((t) => noise(t, 0.1, 3500, 0.6)); tone(131, 0, 1.6, 'sawtooth', 0.1, 262); },
  // Kreide quietscht, dann kommt der Falsch-Ton
  'Mathe-Mann': () => { [0, 0.18, 0.36].forEach((t) => tone(2500, t, 0.12, 'sine', 0.08, 3100)); [0.65, 1].forEach((t, i) => tone(116, t, i ? 0.8 : 0.25, 'square', 0.18)); },
  // Gackern und ein Ei
  'Gut gelegt': () => { [0, 0.16, 0.32, 0.48].forEach((t) => tone(760, t, 0.08, 'sawtooth', 0.14, 480)); tone(560, 0.66, 0.4, 'sawtooth', 0.16, 1150); tone(280, 1.15, 0.16, 'sine', 0.5, 950); [784, 1047].forEach((f, i) => tone(f, 1.4 + i * 0.12, 0.4)); },
  Beilage: () => { noise(0, 0.9, 6000, 0.35); bubbles(8, 700); },
  // Zweimal die 1, einmal die 5, dann „Kein Anschluss unter dieser Nummer“
  Verwählt: () => { [[697, 1209], [697, 1209], [770, 1336]].forEach((k, i) => k.forEach((f) => tone(f, i * 0.18, 0.13, 'sine', 0.15))); [950, 1400, 1800].forEach((f, i) => tone(f, 0.75 + i * 0.33, 0.32, 'sine', 0.22)); },
  // Ha, ha, tschi
  'Single-Allergie': () => { noise(0, 0.16, 900, 0.4); noise(0.32, 0.18, 1300, 0.5); noise(0.72, 0.5, 2600, 1); tone(520, 0.72, 0.3, 'sawtooth', 0.12, 180); },
  // Grillen zirpen
  Warten: () => [0, 0.75, 1.5].forEach((t) => [0, 0.06, 0.12, 0.18].forEach((k) => tone(4300, t + k, 0.045, 'sine', 0.12))),
  Kartoffel: () => { [0, 0.3].forEach((t) => { noise(t, 0.1, 300, 1); tone(130, t, 0.18, 'sine', 0.7, 60); }); [659, 880].forEach((f, i) => tone(f, 0.6 + i * 0.14, 0.4, 'square', 0.1)); },
  // Zweimal klopfen, das sieht meist nur, wer eintippt
  'Double In': () => { [0, 0.16].forEach((t) => noise(t, 0.08, 400, 0.6)); [659, 880].forEach((f, i) => tone(f, 0.3 + i * 0.1, 0.25, 'triangle', 0.18)); },
  // Lässiger Bass, dann ein Schimmern, wenn die Brille sitzt
  Souverän: () => { [98, 98, 117, 131, 98].forEach((f, i) => tone(f, i * 0.2, 0.22, 'sawtooth', 0.2)); [0.2, 0.6, 1].forEach((t) => noise(t, 0.06, 2600, 0.6)); [1319, 1568, 1976, 2637].forEach((f, i) => tone(f, 1.05 + i * 0.07, 0.6, 'sine', 0.14)); },
  // Akkordeon-Walzer
  'Deuxty-deux': () => [[330, 0], [415, 0.2], [415, 0.4], [330, 0.6], [440, 0.8], [440, 1], [494, 1.2]].forEach(([f, t], i) => [1, 1.01, 1.5].forEach((k) => tone(f * k, t, i === 6 ? 0.8 : 0.18, 'sawtooth', 0.07))),
  // Anlauf nach oben, dann Absturz und Aufprall
  'Single Out': () => { [392, 523, 659].forEach((f, i) => tone(f, i * 0.09, 0.1, 'square', 0.1)); tone(880, 0.32, 0.8, 'sawtooth', 0.16, 70); noise(1.1, 0.3, 240, 1); tone(75, 1.1, 0.5, 'sine', 0.8, 34); },
  // Zwei fragende Töne, dann schnalzt die Brille
  Verlesen: () => { [[440, 0], [415, 0.22], [440, 0.6], [622, 0.8]].forEach(([f, t]) => tone(f, t, 0.24, 'triangle', 0.25)); noise(1.15, 0.05, 3200, 0.8); },
  // Schnauben, Schritte, Tür zu
  Ragequit: () => { tone(160, 0, 0.7, 'sawtooth', 0.2, 320); noise(0, 0.6, 700, 0.5); [0.7, 0.88, 1.06].forEach((t) => noise(t, 0.07, 220, 0.8)); noise(1.3, 0.35, 260, 1); tone(70, 1.3, 0.6, 'sine', 0.9, 32); },
  // Motor heult auf, dann pfeift der Schiedsrichter ab
  Frühstart: () => { tone(70, 0, 0.9, 'sawtooth', 0.16, 340); noise(0.1, 0.8, 500, 0.4); [0.95, 1.3].forEach((t, i) => { for (let k = 0; k < (i ? 9 : 4); k++) tone(k % 2 ? 2700 : 2450, t + k * 0.05, 0.05, 'square', 0.1); }); },
  // Boom Bap mit Bass
  '187': () => {
    const beat = 0.33;
    [0, 2.5, 4, 6.5, 8].forEach((b) => tone(130, b * beat, 0.22, 'sine', 0.9, 38));
    [2, 6, 10].forEach((b) => noise(b * beat, 0.16, 1900, 1));
    for (let b = 0; b < 11; b++) noise(b * beat, 0.04, 8000, 0.35);
    [55, 55, 65, 49, 55].forEach((f, i) => tone(f, i * 2 * beat, 0.6, 'sawtooth', 0.12));
  },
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
const DART_SOUNDS: Record<(typeof PICKABLE)[number], () => void> = {
  bounce: () => { tone(900, 0, 0.08); tone(600, 0.12, 0.07); tone(700, 0.22, 0.05); },
  robin: () => { noise(0, 0.05, 3000); [660, 880, 1320].forEach((f, i) => tone(f, 0.1 + i * 0.09, 0.25)); },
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
const LOOK: Partial<Record<Kind, string>> = {
  Shanghai: 'shanghai', Notruf: 'notruf', 'Super-Notruf': 'notruf super', Littler: 'littler', 'Kein Littler': 'nope',
  'Big Fish': 'fish big', 'Little Fish': 'fish', '106': 'gag',
  Polizei: 'notruf', ERROR: 'glitch', 'Schnapszahl-Wurf': 'cheers', 'Taktische Null': 'tactic', Straße: 'road',
  'TRIPLE 1 GANG': 'gang', 'TRIPLE 5 GANG': 'gang five',
  ÖLF: 'scene seal', Fabi: 'scene spy', Casino: 'scene casino', 'Mathe-Mann': 'chalk', 'Gut gelegt': 'scene laid', Verwählt: 'scene phone',
  'Single-Allergie': 'scene sneeze', Warten: 'scene snail', Kartoffel: 'scene potato',
  'Double In': 'knock', Ragequit: 'doors', Souverän: 'scene cool', 'Deuxty-deux': 'scene deux', 'Single Out': 'scene oneout', Verlesen: 'scene chart', Frühstart: 'scene race', '187': 'scene rap',
};
const GLASS = <><path d="M9 6h18l-3 25H12Z" fill="#dfeef2" opacity=".55" /><path d="M10 14h16l-2 15H12Z" fill="#e6a93c" /><path d="M9 6h18l-3 25H12Z" fill="none" stroke="#f5efe2" stroke-width="2" /></>;
const STAR = 'M18 3l4 10 11 1-8 7 3 11-10-6-10 6 3-11-8-7 11-1Z';
const tag = (t: string, fill: string) => <><rect x="1" y="7" width="34" height="22" rx="4" fill={fill} stroke="#f5efe2" stroke-width="2" /><text x="18" y="24.5" text-anchor="middle" font-size="17" font-weight="700" fill="#fff">{t}</text></>;
const CAR = <><path d="M27 3h10v5H27Z" fill="#2f7bff" /><path d="M14 10c2-3 4-4 8-4h20c5 0 8 2 12 8l10 2c4 1 6 3 6 7v5H2V17c0-3 2-4 5-4Z" fill="#f5efe2" /><path d="M2 18h68v6H2Z" fill="#1f5fd0" /><path d="M18 13l3-4h9v5H18ZM33 9h9c3 0 5 1 7 5H33Z" fill="#24303f" /><circle cx="17" cy="29" r="6" fill="#171614" /><circle cx="54" cy="29" r="6" fill="#171614" /><circle cx="17" cy="29" r="2.5" fill="#b3aa9b" /><circle cx="54" cy="29" r="2.5" fill="#b3aa9b" /></>;
const COIN = <><circle cx="18" cy="18" r="14" fill="#e6b93c" /><text x="18" y="25" text-anchor="middle" font-size="20" font-weight="700" fill="#8d6411">7</text></>;
const SHAPES: Partial<Record<Kind, preact.JSX.Element>> = {
  Check: <path d={STAR} fill="#5c9dff" />,
  Polizei: BLUE,
  ERROR: <><path d="M18 3l16 29H2Z" fill="#ffe14a" /><path d="M18 13v9M18 26v3" stroke="#171614" stroke-width="3.5" /></>,
  'Taktische Null': <text x="18" y="30" text-anchor="middle" font-size="34" font-weight="700" fill="#7fd08a">0</text>,
  'Tops-Tops': tag('D20', '#c8362e'),
  'Triple-Double': tag('T+D', '#1f7a48'),
  'Double-Double': tag('D+D', '#7d55b8'),
  'TRIPLE 1 GANG': tag('T1', '#1f7a48'),
  'TRIPLE 5 GANG': tag('T5', '#c8362e'),
  'Double In': tag('D', '#1f7a48'),
  Souverän: <path d={STAR} fill="#f0c04a" />,
  'Single Out': <text x="18" y="32" text-anchor="middle" font-size="38" font-weight="700" fill="#ffe14a">1</text>,
  'Bullseye-Finish': <><circle cx="18" cy="18" r="16" fill="#e8d9b5" /><circle cx="18" cy="18" r="11" fill="#1f7a48" /><circle cx="18" cy="18" r="5.5" fill="#c8362e" /></>,
  Straße: tag('+1', '#4a4a4a'),
  Chips: <><path d="M4 22C2 10 16 2 27 6s9 18-2 23S6 32 4 22Z" fill="#eebc4a" /><path d="M9 21c1-7 8-11 15-9" stroke="#c48a22" stroke-width="2" fill="none" /></>,
  Flips: <path d="M6 24c-5-7 1-13 7-12 1-8 12-9 13-1 8 0 9 10 2 12-2 8-11 7-13 3-3 2-7 1-9-2Z" fill="#e3a860" stroke="#b97830" stroke-width="1.5" />,
  Zwiebelringe: <><ellipse cx="18" cy="18" rx="12" ry="10" fill="none" stroke="#c57d2c" stroke-width="8" /><ellipse cx="18" cy="17" rx="12" ry="10" fill="none" stroke="#e9ab55" stroke-width="4" /></>,
  'Leere Tüte': <><path d="M8 5h20l-2 26H10Z" fill="#c8362e" /><path d="M8 5l4 4 3-4 3 4 3-4 3 4 4-4" fill="#e8d9b5" /><circle cx="18" cy="20" r="5" fill="#e8d9b5" /></>,
  Tonne: <><path d="M9 4h18c4 9 4 19 0 28H9C5 23 5 13 9 4Z" fill="#9b6236" /><path d="M7 11h22M7 25h22" stroke="#3a3632" stroke-width="3" /></>,
  Jackpot: COIN,
  Shanghai: <><path d="M18 1v5M18 30v5" stroke="#ffe08a" stroke-width="2" /><ellipse cx="18" cy="18" rx="14" ry="11" fill="#d5301f" /><path d="M12 8q-5 10 0 20M24 8q5 10 0 20M18 7v22" stroke="#ffb347" stroke-width="1.5" fill="none" /><path d="M12 6h12M12 30h12" stroke="#ffe08a" stroke-width="3" /></>,
  Notruf: BLUE,
  'Super-Notruf': BLUE,
  Littler: <><path d="M5 14c4-9 22-9 26 0l-11 19h-4Z" fill="#e3b06a" /><path d="M7 13c5-6 17-6 22 0-5 5-17 5-22 0Z" fill="#8a4a24" /><path d="M9 13q3-5 6-1t6-1 6 1" stroke="#5fa83a" stroke-width="3" fill="none" /><circle cx="13" cy="10" r="2" fill="#d8392b" /><circle cx="22" cy="9" r="2" fill="#d8392b" /></>,
  'Kein Littler': <path d="M7 7l22 22M29 7L7 29" stroke="#c8362e" stroke-width="8" stroke-linecap="round" />,
  'Big Fish': FISH('#3f8fc4', '#cfe6f2'),
  'Little Fish': FISH('#f08a2c', '#ffe0b0'),
  '106': <><circle cx="18" cy="18" r="17" fill="#171614" stroke="#ff5fb0" stroke-width="2" /><text x="18" y="24" text-anchor="middle" font-size="17" font-weight="700" fill="#ffe14a">106</text></>,
  Schnapszahl: GLASS,
  ÖLF: FISH('#7fb4d6', '#e6f2f8'),
  Fabi: <text x="18" y="31" text-anchor="middle" font-size="36" font-weight="700" fill="#ffe14a">?</text>,
  Casino: COIN,
  'Mathe-Mann': <path d="M4 11h12M10 5v12M22 11h11M6 23l9 9M15 23l-9 9M22 25h11M22 30h11" stroke="#f5efe2" stroke-width="2.5" stroke-linecap="round" />,
  'Schnapszahl-Wurf': GLASS,
  '180': <path d={STAR} fill="#c8362e" />,
};

type Art = keyof typeof ART;
/** Großes Bild in der Mitte */
const HERO: Partial<Record<Kind, Art>> = {
  ÖLF: 'seal', Fabi: 'spy', Casino: 'slot', 'Gut gelegt': 'hen', Verwählt: 'phone', 'Single-Allergie': 'sneeze', Warten: 'snail', Kartoffel: 'potato',
  Frühstart: 'flag', '187': 'boombox', Souverän: 'cool', 'Deuxty-deux': 'peace', 'Single Out': 'facepalm', Verlesen: 'glasses', Ragequit: 'rage',
};
const BITS: Partial<Record<Kind, Art>> = { 'Gut gelegt': 'egg', Verwählt: 'phone', 'Single-Allergie': 'heart', Warten: 'glass', Kartoffel: 'potato', Beilage: 'cup', Frühstart: 'flag', '187': 'note', 'Deuxty-deux': 'peace', Verlesen: 'glasses', Ragequit: 'rage' };
const Picture = ({ art, ...rest }: { art: Art; class?: string }) => <svg viewBox="0 0 36 36" {...rest} dangerouslySetInnerHTML={{ __html: ART[art] }} />;
/** Kopfrechnen auf der Tafel des Mathe-Manns: Text, links und oben in Prozent */
const SUMS: [string, number, number][] = [['3 − 19 = ?', 6, 8], ['T20 = 70', 62, 12], ['40 : 2 = D10', 10, 74], ['501 − 60 = 451', 54, 80], ['17 + 17 = 36', 74, 68], ['π · 180', 4, 44]];

/** Sehtest hinter „Verlesen!“ */
const CHART = ['E', 'F P', 'T O Z', 'L P E D', '3 8 4 0 1'];

/** Leuchten am Bildschirmrand: Rot beim Punkten, Blau beim Check. `power` von 0 bis 1 */
export interface Glow {
  color: 'red' | 'blue';
  power: number;
}
/** Ein Effekt mit Ton und Ansage. `play` spielt mehrere nacheinander. */
export interface Fx {
  title: string;
  sub?: string;
  kind?: Kind;
  look?: string;
  /** Anderes Bild für die fallenden Teile als in BITS */
  bits?: Art;
  glow?: Glow;
  /** Dauer in ms */
  ms: number;
  sound: () => void;
  speak?: string;
}
type Show = Fx & { key: number };
let show: (s: Show) => void = () => undefined;

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
/** Schlag, je mehr Punkte, desto wuchtiger */
const boom = (p: number) => { tone(120, 0, 0.3 + p * 0.5, 'sine', 0.35 + p * 0.5, 34); noise(0, 0.12 + p * 0.25, 260 + p * 300, 0.4 + p * 0.6); };

export const specialFx = (t: SpecialTurn, glow?: Glow, sub = t.sub): Fx => {
  if (t.kind === 'Ansage') return { title: t.name, look: 'small', ms: 1300, sound: SOUNDS.Ansage, speak: t.speak ?? t.name };
  return {
    title: t.kind === 'Polizei' ? pick(['Polizei!', 'Pozilei!']) : t.name, sub, kind: t.kind, look: LOOK[t.kind] ?? (glow?.color === 'blue' ? 'check' : ''), glow,
    ms: t.kind === 'Double In' ? 1500 : LOOK[t.kind] ? 3200 : 2600, sound: SOUNDS[t.kind], speak: t.speak ?? t.name,
    bits: t.kind === 'Beilage' && !t.name.includes('Cola') ? 'salt' : undefined,
  };
};
export const dartFx = (x: Special): Fx => ({ title: SPECIALS[x], look: 'small', ms: 1100, sound: () => { if (x !== 'oops' && x !== 'curse') DART_SOUNDS[x](); } });
const CASINO = ['FRÄNKSETÄNK nimmt das Casino aus!', 'Frank sprengt die Bank!', 'Frank hat jetzt Hausverbot im Casino!', 'FRÄNKSETÄNK gehört die 7!', 'Das Casino ruft Frank ein Taxi!'];
export const casinoFx = (glow?: Glow, sub = 'Schon wieder nur 7er'): Fx => specialFx({ kind: 'Casino', name: pick(CASINO), sub }, glow);
export const fabiFx = (own: boolean, glow?: Glow): Fx => specialFx({ kind: 'Fabi', name: 'Fabi, bist du es?', sub: own ? 'Signature-Wurf' : undefined }, glow);
export const deuxFx = (glow?: Glow): Fx => {
  const one = Math.random() < 0.5;
  return specialFx({ kind: 'Deuxty-deux', name: one ? 'Deuxty-deux' : 'Deux davon: \u270c\ufe0f', sub: one ? '20 + 1 + 1' : undefined, speak: one ? 'Dööti dö' : 'Dö davon' }, glow);
};
/** Zum Start eines Matches, wenn der fehlt, der angefangen hätte */
export const ragequitFx = (gone: string, first: string): Fx =>
  ({ ...specialFx({ kind: 'Ragequit', name: `Durch den RAGEQUIT von ${gone}`, sub: `fängt nun ${first} an`, speak: `Durch den Ragequit von ${gone} fängt nun ${first} an` }), ms: 4200 });
/** Double beim Punkten, lange vor dem ersten möglichen Check */
export const earlyFx = (name: string, d: Dart): Fx => specialFx({ kind: 'Frühstart', name: `${name} ist schon am checken`, sub: `${dartLabel(d)} beim Scoring` });
export const kizFx = (): Fx =>
  ({ ...specialFx({ kind: '187', name: 'Wieso bin ich bei K.I.Z gelandet, ich wär lieber bei 187?', speak: 'Wieso bin ich bei K I Z gelandet, ich wär lieber bei eins acht sieben?' }), ms: 4500 });
export const misdialedFx = (): Fx => specialFx({ kind: 'Verwählt', name: 'Verwählt!', sub: 'Kein Anschluss unter dieser Nummer' });
/** `strong`: mit Bild und Herzen statt nur als kurze Zeile */
export const allergyFx = (strong: boolean): Fx =>
  strong ? specialFx({ kind: 'Single-Allergie', name: 'Single-Allergie!', sub: pick(['Gesundheit!', 'Bitte Abstand halten', 'Schon wieder keine Single']) })
    : { title: 'Single-Allergie!', look: 'small', ms: 1100, sound: () => { noise(0, 0.12, 1100, 0.4); noise(0.2, 0.3, 2600, 0.8); } };
/** Wer dran ist, wirft nicht. */
export const waitFx = (potato: boolean): Fx =>
  potato ? specialFx({ kind: 'Kartoffel', name: 'Björn, du bist!' }) : specialFx({ kind: 'Warten', name: 'Immer wenn er dran ist' });
/** Triple 0: kurz und klein, das kommt oft vor */
export const blankFx = (): Fx => ({ title: 'Triple 0', look: 'small', ms: 1100, sound: () => [330, 262, 196].forEach((f, i) => tone(f, i * 0.13, 0.16, 'sine', 0.25)) });

/** Ab hier leuchtet eine Aufnahme */
export const GLOW_FROM = 95;
export const scoreGlow = (scored: number): Glow | undefined => (scored >= GLOW_FROM ? { color: 'red', power: 0.25 + (0.75 * (scored - GLOW_FROM)) / (180 - GLOW_FROM) } : undefined);
export const scoreFx = (scored: number, glow: Glow): Fx =>
  ({ title: String(scored), look: 'hit', glow, ms: 1100 + glow.power * 900, sound: () => { boom(glow.power); if (glow.power > 0.5) tone(392, 0.12, 0.5, 'square', 0.1, 784); } });
export const checkGlow = (t: Pick<TurnView, 'before' | 'darts'>): Glow => ({ color: 'blue', power: finishTier(t) / 5 });
export const checkFx = (t: Pick<TurnView, 'before' | 'darts'>): Fx => {
  const tier = finishTier(t);
  return {
    title: tier > 2 ? 'High Finish!' : 'Check!', sub: `${t.before}${tier === 2 && t.darts.length === 3 ? ' mit dem letzten Dart' : ''}`, kind: tier > 1 ? 'Check' : undefined, look: 'check', glow: checkGlow(t),
    ms: [1300, 1700, 2600, 3000, 3400][tier - 1], sound: () => { chime(tier + 1); if (tier > 2) boom(tier / 5); }, speak: tier > 2 ? `High Finish, ${t.before}` : undefined,
  };
};

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Die Anzeige zuckt unter dem Einschlag. */
function shake(power: number) {
  if (!quality.level || calm.matches) return;
  const d = 3 + power * 11;
  const at = (x: number, y: number) => ({ transform: `translate(${x * d}px, ${y * d}px)` });
  document.querySelector('.game')?.animate([at(0, 0), at(-1, 0.6), at(0.8, -0.7), at(-0.5, 0.4), at(0.3, -0.2), at(0, 0)], { duration: 220 + power * 260, easing: 'ease-out' });
}

let queued: ReturnType<typeof setTimeout> | undefined;
/** Spielt Effekte nacheinander ab. Ein neuer Aufruf verwirft, was noch wartet. */
export function play(list: Fx[], first = true) {
  clearTimeout(queued);
  const [f, ...rest] = list;
  if (!f) return;
  if (db.settings.effects) {
    show({ ...f, key: Date.now() });
    if (f.glow) shake(f.glow.power);
  }
  if (db.settings.sound) f.sound();
  if (db.settings.voice && f.speak) say(f.speak, !first);
  if (rest.length) queued = setTimeout(() => play(rest, false), f.ms + 100);
}
/** Sagt den Gewinner an, nach der Ansage des Siegwurfs. */
export function announce(name: string, match: boolean) {
  clearTimeout(queued); // eine Schnapszahl von vorher käme sonst dazwischen
  if (db.settings.voice) say(match ? `${name} gewinnt das Match` : `Leg für ${name}`, true);
}

const BEAM: Kind[] = ['Shanghai', 'Littler', 'Bullseye-Finish', 'TRIPLE 1 GANG', 'TRIPLE 5 GANG', 'Casino', 'Souverän'];
export function Effects() {
  const [s, set] = useState<Show>();
  const [, redraw] = useState(0);
  show = set;
  useEffect(() => {
    if (!s) return;
    const stop = s.kind || s.glow ? watch(() => redraw((n) => n + 1)) : undefined;
    const t = setTimeout(() => set(undefined), s.ms);
    return () => { clearTimeout(t); stop?.(); };
  }, [s]);
  if (!s) return null;
  const { kind, glow } = s;
  const top = glow?.power === 1;
  const hero = kind && HERO[kind];
  const bits = s.bits ?? (kind && BITS[kind]);
  return (
    <div class={`fx ${s.look ?? ''}`} key={s.key} role="status">
      {glow && <div class={`glow ${glow.color}`} style={{ '--g': `${7 + glow.power * 20}vmin`, opacity: 0.45 + glow.power * 0.55, animationDuration: `${s.ms}ms` }} />}
      {glow && glow.power > 0.5 && quality.level > 0 && <i class={`wave ${glow.color}`} />}
      {quality.level > 1 && kind && (BEAM.includes(kind) || (top && kind !== 'Big Fish')) && <svg class="beam" viewBox="-100 -100 200 200">{Array.from({ length: 10 }, (_, i) => <path key={i} d="M0 0L-16 -100H16Z" transform={`rotate(${i * 36})`} />)}</svg>}
      {kind === 'Taktische Null' && <svg class="scope" viewBox="-50 -50 100 100"><path d="M0 0V-46A46 46 0 0 1 40 -23Z" /><circle r="46" /><circle r="30" /><path d="M-50 0H-12M12 0H50M0 -50V-12M0 12V50" /></svg>}
      {kind === 'Straße' && <i class="lane" />}
      {kind && Array.from({ length: kind === 'Double In' ? 6 : [10, 24, 44][quality.level] }, (_, i) => (
        <svg key={i} class="bit" viewBox="0 0 36 36" style={{
          left: `${(i * 37) % 100}%`, '--y': `${(i * 41) % 92}vh`, width: `${34 + ((i * 13) % 40)}px`, animationDelay: `${((i * 29) % 90) / 100}s`,
          '--spin': `${((i * 97) % 720) - 360}deg`,
        }} {...(bits ? { dangerouslySetInnerHTML: { __html: ART[bits] } } : { children: SHAPES[kind] })} />
      ))}
      {kind === 'Big Fish' && <svg class="whopper" viewBox="0 0 36 36">{SHAPES['Big Fish']}</svg>}
      {(kind === 'TRIPLE 1 GANG' || kind === 'TRIPLE 5 GANG') && <div class="crew">{[0, 1, 2].map((i) => <svg key={i} viewBox="0 0 36 36">{SHAPES[kind]}</svg>)}</div>}
      {kind === 'Mathe-Mann' && SUMS.map(([t, x, y], i) => <b key={t} class="sum" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${0.25 + i * 0.22}s` }}>{t}</b>)}
      {kind === 'Verlesen' && <div class="letters">{CHART.map((t, i) => <b key={t} style={{ fontSize: `${17 - i * 3}vmin` }}>{t}</b>)}</div>}
      {kind === 'Ragequit' && <><i class="door l" /><i class="door r" /></>}
      {kind === 'Frühstart' && <i class="checkers" />}
      {kind === 'Fabi' && <i class="torch" />}
      {hero && <Picture art={hero} class="hero" />}
      {kind === 'ÖLF' && <Picture art="seal" class="hero two" />}
      {kind === 'Polizei' && <svg class="car" viewBox="0 0 72 36">{CAR}</svg>}
      {kind === 'Schnapszahl-Wurf' && <><svg class="glass l" viewBox="0 0 36 36">{GLASS}</svg><svg class="glass r" viewBox="0 0 36 36">{GLASS}</svg></>}
      <strong data-text={s.title}>{s.title}{s.sub && <small>{s.sub}</small>}</strong>
    </div>
  );
}
