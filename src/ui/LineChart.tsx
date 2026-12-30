import { useEffect, useRef, useState } from 'preact/hooks';
import type { FormPoint } from '../engine/stats';
import { profile } from '../store';
import { day, go, num } from './bits';

export interface Series {
  id: string;
  color: string;
}

/** Average je Match als Linie. Tippen oder Darüberfahren zeigt die Werte eines Matches. `page`, `one` und `label` passen sie für Trainings an. */
export function LineChart({ points, series, page = 'game-', one = 'Match', label = 'Average pro Match im Verlauf' }: { points: FormPoint[]; series: Series[]; page?: string; one?: string; label?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [w, setW] = useState(600);
  const [at, setAt] = useState<number>();
  useEffect(() => {
    const f = () => setW(ref.current?.clientWidth || ref.current?.getBoundingClientRect().width || 600);
    f();
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  useEffect(() => setAt(undefined), [points]);
  const H = 240;
  const [l, r, t, b] = [34, 12, 10, 24];
  const all = points.flatMap((p) => Object.values(p.avg));
  const step = [5, 10, 20, 30, 60].find((s) => Math.max(...all) / s <= 5) ?? 60;
  const top = Math.max(step, Math.ceil(Math.max(...all) / step) * step);
  const x = (i: number) => l + (points.length < 2 ? 0.5 : i / (points.length - 1)) * (w - l - r);
  const y = (v: number) => t + (1 - v / top) * (H - t - b);
  const pick = (e: PointerEvent | MouseEvent) => {
    const px = e.clientX - ref.current!.getBoundingClientRect().left;
    const i = Math.round(((px - l) / (w - l - r)) * (points.length - 1));
    setAt(Math.min(points.length - 1, Math.max(0, i)));
  };
  const cur = at === undefined ? undefined : points[at];
  return (
    <div>
      <svg ref={ref} class="linechart" height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={label} onClick={pick} onPointerMove={pick}>
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}><line class="grid" x1={l} x2={w - r} y1={y(v)} y2={y(v)} /><text x={l - 8} y={y(v) + 4} text-anchor="end">{v}</text></g>
        ))}
        {points.length > 0 && <text x={l} y={H - 4}>{day(points[0].at)}</text>}
        {points.length > 1 && <text x={w - r} y={H - 4} text-anchor="end">{day(points[points.length - 1].at)}</text>}
        {at !== undefined && <line class="cross" x1={x(at)} x2={x(at)} y1={t} y2={H - b} />}
        {series.map((s) => {
          const own = points.map((p, i) => ({ i, v: p.avg[s.id] })).filter((p) => p.v !== undefined);
          return <g key={s.id}>
            <polyline points={own.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} style={{ stroke: s.color }} />
            {own.map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={p.i === at ? 7 : 5} style={{ fill: s.color }} />)}
          </g>;
        })}
      </svg>
      <div class="readout" aria-live="polite">
        {cur ? <><span>{day(cur.at)}: {series.filter((s) => cur.avg[s.id] !== undefined).map((s) => `${profile(s.id).name} ${num(cur.avg[s.id], 2)}`).join(', ')}</span> <a href={'#' + page + cur.match} onClick={(e) => { e.preventDefault(); go(page + cur.match); }}>{one} ansehen</a></>
          : <span class="hint">Tippe auf ein {one}, um die Werte zu sehen.</span>}
      </div>
    </div>
  );
}
