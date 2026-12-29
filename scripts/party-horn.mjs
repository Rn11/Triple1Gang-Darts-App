// Erzeugt src/ui/party-horn.mp3 rein rechnerisch, ohne fremde Aufnahme. Aufruf: node scripts/party-horn.mjs (braucht ffmpeg)
import { execFileSync } from 'node:child_process';

const SR = 176400; // vierfach, damit die Obertöne nicht spiegeln; ffmpeg rechnet herunter
const LEN = 0.98;
const n = Math.round(SR * LEN);
let seed = 1;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647) * 2 - 1;
/** Stückweise lineare Kurve aus [Zeit, Wert] */
const curve = (pts) => (t) => {
  const i = pts.findIndex(([x]) => x > t);
  if (i < 0) return pts[pts.length - 1][1];
  if (!i) return pts[0][1];
  const [[a, u], [b, v]] = [pts[i - 1], pts[i]];
  return u + ((v - u) * (t - a)) / (b - a);
};
const bandpass = (f, q) => {
  const w = (2 * Math.PI * f) / SR;
  const al = Math.sin(w) / (2 * q);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (al * (x - x2) + 2 * Math.cos(w) * y1 - (1 - al) * y2) / (1 + al);
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  };
};

// Anblasen, Ton steigt beim Ausrollen, hält, sackt am Ende ab
const pitch = curve([[0, 250], [0.07, 345], [0.16, 372], [0.6, 384], [0.72, 368], [0.84, 270]]);
const blow = curve([[0, 0], [0.025, 0.55], [0.09, 1], [0.6, 0.85], [0.72, 0.6], [0.83, 0]]);
const paper = curve([[0, 0.5], [0.03, 1], [0.2, 0.25], [0.3, 0], [0.76, 0], [0.8, 0.45], [0.96, 0]]);

const body = [[420, 1.5, 0.7], [1500, 3, 1.5], [2700, 4, 1.1], [4300, 4, 0.8], [6500, 3, 0.6]].map(([f, q, g]) => [bandpass(f, q), g]);
const rustle = bandpass(4200, 0.8);
const breath = bandpass(3000, 0.7);
let phase = 0, wob = 0, crackle = 0;
const out = new Float64Array(n);
for (let i = 0; i < n; i++) {
  const t = i / SR;
  wob += (rnd() * 0.6 - wob) * 0.002; // leicht unruhiger Ton
  phase += (pitch(t) * (1 + wob * 0.25 + 0.012 * Math.sin(2 * Math.PI * 27 * t))) / SR;
  // Das Plättchen öffnet nur einen Teil jeder Schwingung und schlägt dann zu: daher das Schnarren
  const p = phase % 1;
  const reed = p < 0.38 ? 1.5 * (p / 0.38) ** 0.8 : 0;
  const src = blow(t) * (reed - 0.28 + rnd() * 0.12 * (reed + 0.1));
  let s = src * 0.25;
  for (const [f, g] of body) s += f(src) * g;
  // Knistern des Papiers beim Aus- und Einrollen
  if (rnd() > 1 - 2 * (260 / SR)) crackle = 0.5 + Math.abs(rnd());
  crackle *= 1 - 1 / (SR * 0.0025);
  s += rustle(rnd() * crackle) * paper(t) * 1.6 + breath(rnd()) * blow(t) * 0.12;
  out[i] = Math.tanh(s * 1.4);
}
const max = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const pcm = Buffer.from(Float32Array.from(out, (x) => (x / max) * 0.65).buffer);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1',
  '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k', '-write_xing', '0', '-id3v2_version', '0', 'src/ui/party-horn.mp3'], { input: pcm });
