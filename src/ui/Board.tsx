import { RING, type Dart, type Mult } from '../engine/board';

// Radien der echten Scheibe in mm
const R = { bull: 6.35, ring: 15.9, t0: 97, t1: 107, d0: 160, d1: 170, edge: 205 };
const pt = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
};
const wedge = (r0: number, r1: number, i: number) => {
  const [a, b] = [i * 18 - 9, i * 18 + 9];
  return `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}A${r0} ${r0} 0 0 0 ${pt(r0, a)}Z`;
};
const PARTS: [Mult, number, number][] = [[1, R.ring, R.t0], [3, R.t0, R.t1], [1, R.t1, R.d0], [2, R.d0, R.d1]];

/** Mischt --raise und --hot, color-mix() fehlt in alten WebViews */
const glow = (x: number) => `rgb(${[[36, 240], [33, 192], [30, 74]].map(([a, b]) => Math.round(a + (b - a) * x)).join()})`;

/** Dartscheibe: Dekoration, Eingabefeld (onPick) oder Trefferkarte (heat: 0 bis 1). */
export function Board({ onPick, heat, label }: { onPick?: (d: Dart) => void; heat?: (s: number, m: Mult) => number; label?: string }) {
  // Beim Tippen dürfen die schmalen Ringe breiter sein als auf der echten Scheibe
  const parts: typeof PARTS = onPick ? [[1, 22, 84], [3, 84, 110], [1, 110, 146], [2, 146, 172]] : PARTS;
  const fill = (i: number, m: Mult) =>
    heat ? glow(heat(RING[i], m))
      : m === 1 ? (i % 2 ? 'var(--sisal)' : 'var(--key)') : i % 2 ? 'var(--green)' : 'var(--red)';
  const pick = (d: Dart) => (onPick ? { onClick: () => onPick(d) } : {});
  const bull = (m: 1 | 2) => (heat ? glow(heat(25, m)) : m === 1 ? 'var(--green)' : 'var(--red)');
  return (
    <svg class={'board' + (onPick ? ' live' : '')} viewBox="-206 -206 412 412" role="img" aria-label={label ?? 'Dartscheibe'}>
      <circle r={R.edge} fill="#0d0c0b" {...pick({ s: 0, m: 1 })} />
      {RING.map((n, i) => (
        <g key={n} stroke="var(--wire)" stroke-width="1">
          {parts.map(([m, a, b], k) => <path key={k} d={wedge(a, b, i)} fill={fill(i, m)} {...pick({ s: n, m })} />)}
          <text x={pt(188, i * 18).split(' ')[0]} y={pt(188, i * 18).split(' ')[1]} dy="8" text-anchor="middle" font-size="24" font-weight="600" fill="var(--ink)" stroke="none">{n}</text>
        </g>
      ))}
      <circle r={onPick ? 22 : R.ring} fill={bull(1)} stroke="var(--wire)" {...pick({ s: 25, m: 1 })} />
      <circle r={onPick ? 10 : R.bull} fill={bull(2)} stroke="var(--wire)" {...pick({ s: 25, m: 2 })} />
    </svg>
  );
}
