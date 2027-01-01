import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import {
  Anchor, ArrowLeft, Axe, Beer, Cat, Crosshair, Crown, Dog, Flame, Ghost, Guitar, Pizza, Rocket, Skull, Swords, Target, Trophy, X, Zap,
} from 'lucide-preact';
import type { Kind } from '../engine/records';
import { profile } from '../store';
import { Carrot, Custard, Octopus } from './emoji';

const Dart = (p: { size?: number | string }) => (
  <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 22 9 15M8 13l3 3 5-5-3-3zM15 9l2-6 2 2 2 2-6 2" />
  </svg>
);
const Flight = (p: { size?: number | string }) => (
  <svg width={p.size} height={p.size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 22V2M12 4 5 8v7l7 3 7-3V8z" />
  </svg>
);
const text = (t: string) => (p: { size?: number | string }) => (
  <svg width={p.size} height={p.size} viewBox="0 0 24 24">
    <text x="12" y="17" text-anchor="middle" font-size={t.length > 2 ? 12.5 : 15} font-weight="700" font-family="Barlow Condensed" fill="currentColor">{t}</text>
  </svg>
);

export const ICONS: Record<string, { label: string; C: (p: { size?: number | string }) => JSX.Element }> = Object.fromEntries(
  (
    [
      ['octopus', 'Oktopus', Octopus], ['custard', 'Custard', Custard], ['carrot', 'Karotte', Carrot],
      ['target', 'Scheibe', Target], ['dart', 'Dart', Dart], ['flight', 'Flight', Flight], ['bull', 'Fadenkreuz', Crosshair],
      ['t20', 'T20', text('T20')], ['180', '180', text('180')], ['t1', 'T1', text('T1')], ['trophy', 'Pokal', Trophy],
      ['crown', 'Krone', Crown], ['skull', 'Schädel', Skull], ['ghost', 'Geist', Ghost], ['flame', 'Flamme', Flame],
      ['zap', 'Blitz', Zap], ['beer', 'Bier', Beer], ['pizza', 'Pizza', Pizza], ['cat', 'Katze', Cat], ['dog', 'Hund', Dog],
      ['guitar', 'Gitarre', Guitar], ['rocket', 'Rakete', Rocket], ['axe', 'Axt', Axe], ['swords', 'Schwerter', Swords], ['anchor', 'Anker', Anchor],
    ] as [string, string, never][]
  ).map(([id, label, C]) => [id, { label, C }]),
);
export const COLORS = ['#c8362e', '#e0702a', '#d9a521', '#2f8f57', '#2a8c99', '#3f6fc4', '#7d55b8', '#b9487f', '#7b6a58', '#d8c9a3',
  '#8e1f3a', '#f2938c', '#f2d64b', '#9ccb3b', '#1d4d3a', '#7fd1c7', '#8fc1ee', '#22315e', '#c9a4e6', '#8a8f98'];
/** Auf hellen Farben ist das Symbol dunkel */
const isLight = (c: string) => parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11 > 145;

export function Avatar({ id, size = 40 }: { id: string; size?: number }) {
  const p = profile(id);
  return <Face p={p} size={size} />;
}
export function Face({ p, size = 40 }: { p: { icon: string; color: string; photo?: string }; size?: number }) {
  const I = (ICONS[p.icon] ?? ICONS.target).C;
  return (
    <span class="avatar" style={{ width: `${size}px`, height: `${size}px`, background: p.color, color: isLight(p.color) ? '#171614' : '#fff' }}>
      {p.photo ? <img src={p.photo} alt="" /> : <I size={size * 0.6} />}
    </span>
  );
}

export function Page({ title, children, actions, foot, broad, wide }: { title: string; broad?: boolean; wide?: boolean; children: ComponentChildren; actions?: ComponentChildren; foot?: ComponentChildren }) {
  return (
    <div class={`page${broad ? ' broad' : ''}${wide ? ' wide' : ''}`}>
      <header class="bar">
        <button class="icon" aria-label="Zurück" onClick={() => back()}><ArrowLeft /></button>
        <h1>{title}</h1>
        {actions}
      </header>
      <main>{children}</main>
      {foot && <footer class="foot">{foot}</footer>}
    </div>
  );
}

export function Sheet({ title, onClose, children, must }: { title: string; onClose: () => void; children: ComponentChildren; must?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); if (!must) onClose(); }}
      onClick={(e) => { if (e.target === ref.current && !must) onClose(); }}
      // Sonst schließt der erste Tipp auf eine Taste nur die Bildschirmtastatur
      onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}
    >
      <div class="sheet">
        <header><h2>{title}</h2>{!must && <button class="icon" aria-label="Schließen" onClick={onClose}><X /></button>}</header>
        {children}
      </div>
    </dialog>
  );
}

export function Seg<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div class="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, t]) => (
        <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{t}</button>
      ))}
    </div>
  );
}

export function Stepper({ label, value, min, max, step = 1, onChange, sign, unit = '' }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; sign?: boolean; unit?: string;
}) {
  const go = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  return (
    <div class="field">
      <span>{label}</span>
      <div class="stepper">
        <button aria-label={`${label} verringern`} disabled={value <= min} onClick={() => go(value - step)}>−</button>
        <output>{sign && value > 0 ? '+' : ''}{value}{unit}</output>
        <button aria-label={`${label} erhöhen`} disabled={value >= max} onClick={() => go(value + step)}>+</button>
      </div>
    </div>
  );
}

export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="field toggle">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}

export const go = (to: string) => { location.hash = to; };
/** Ersetzt die aktuelle Seite, damit „Zurück“ nicht in abgeschlossene Formulare führt. */
export const swap = (to: string) => {
  try {
    history.replaceState(null, '', '#' + to);
    dispatchEvent(new HashChangeEvent('hashchange'));
  } catch {
    location.hash = to; // eingebettete Vorschau ohne eigene Adresse
  }
};
let depth = 0;
addEventListener('hashchange', () => depth++);
export const back = () => {
  if (depth > 0) { depth -= 2; history.back(); } else swap('home');
};

// Einmal anlegen: toLocaleString baut das Format sonst bei jedem Aufruf neu, auf alten Geräten dauert das
const formats: Record<number, Intl.NumberFormat> = {};
const format = (digits: number) =>
  (formats[digits] = formats[digits] ?? new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
export const num = (n: number | undefined, digits = 1) => (n === undefined ? '–' : format(digits).format(n));
export const pct = (r: { hit: number; of: number }) => (r.of ? `${num((r.hit / r.of) * 100, r.hit === r.of ? 0 : 1)} %` : '–');
/** Abstand auf der Scheibe, gerechnet in mm, gezeigt in cm */
export const mm = (n: number | undefined) => (n === undefined ? '–' : `${num(n / 10, 1)} cm`);
/** Zahl für Rekorde und Rekordbuch */
export const amount = (kind: Kind, n: number) =>
  kind === 'avg' ? num(n, 2) : kind === 'rate' ? `${num(n * 100, 1)} %` : kind === 'darts' ? `${n} Darts` : kind === 'mean' ? `${num(n, 2)} Darts` : kind === 'mm' ? mm(n) : num(n, 0);
/** Häufigste zuerst, gleich häufige immer in derselben Reihenfolge */
export const byCount = (a: readonly [string, number], b: readonly [string, number]) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1);
// Von Hand statt mit Intl, dessen Datumsformate belegen fast 1 MB
const two = (n: number) => String(n).padStart(2, '0');
export const day = (t: number) => {
  const d = new Date(t);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
};
export const stamp = (t: number) => {
  const d = new Date(t);
  return `${day(t)}, ${two(d.getHours())}:${two(d.getMinutes())} Uhr`;
};
