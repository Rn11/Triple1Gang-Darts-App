import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Delete, Sparkles } from 'lucide-preact';
import { RING, type Dart, type Mult } from '../engine/board';
import type { PadLayout } from '../store';
import { buzz } from '../native';
import { Board } from './Board';

/** Rasterplatz (Spalte, Zeile) jeder Zahl: 7×5-Rahmen, im Uhrzeigersinn wie auf der Scheibe. */
const CELLS: Record<number, [number, number]> = (() => {
  const path: [number, number][] = [];
  for (let c = 4; c <= 7; c++) path.push([c, 1]);
  for (let r = 2; r <= 5; r++) path.push([7, r]);
  for (let c = 6; c >= 1; c--) path.push([c, 5]);
  for (let r = 4; r >= 1; r--) path.push([1, r]);
  for (let c = 2; c <= 3; c++) path.push([c, 1]);
  return Object.fromEntries(path.map((p, i) => [RING[i], p]));
})();

interface Props {
  layout: PadLayout;
  onDart: (d: Dart) => void;
  onSpecial?: () => void;
  onUndo?: () => void;
  disabled?: boolean;
  /** Hervorgehobene Zahlen (Cricket, Rund um die Uhr) */
  mark?: number[];
}

export function Pad({ layout, onDart, onSpecial, onUndo, disabled, mark }: Props) {
  const [m, setM] = useState<Mult>(1);
  const hit = (d: Dart) => {
    if (disabled) return;
    setM(1);
    buzz();
    onDart(d);
  };
  const typed = useRef('');
  useLayoutEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'd' || k === 't') setM((x) => (x === (k === 'd' ? 2 : 3) ? 1 : k === 'd' ? 2 : 3));
      else if (/^\d$/.test(k)) typed.current = (typed.current + k).slice(-2);
      else if (k === 'backspace') { if (typed.current) typed.current = ''; else onUndo?.(); }
      else if (k === 'enter' && typed.current) {
        const s = Number(typed.current);
        typed.current = '';
        e.preventDefault();
        if (s === 50) hit({ s: 25, m: 2 });
        else if (s === 25) hit({ s: 25, m: m === 2 ? 2 : 1 });
        else if (s <= 20) hit({ s, m: s ? m : 1 });
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const Num = (n: number) => (
    <button
      key={n}
      class={`key ${RING.indexOf(n) % 2 ? 'light' : 'dark'} ${mark && !mark.includes(n) ? 'dim' : ''}`}
      style={layout === 'ring' ? { gridColumn: CELLS[n][0], gridRow: CELLS[n][1] } : undefined}
      disabled={disabled}
      aria-label={['', '', 'Double ', 'Triple '][m] + n}
      onClick={() => hit({ s: n, m })}
    >
      {m > 1 && <small>{m === 2 ? 'D' : 'T'}</small>}{n}
    </button>
  );
  const mod = (x: Mult, name: string) => (
    <button class={`key mod m${x}`} aria-pressed={m === x} disabled={disabled} onClick={() => setM(m === x ? 1 : x)}>{name}</button>
  );
  const rest = (
    <>
      {layout !== 'board' && <>
        {mod(2, 'Double')}
        {mod(3, 'Triple')}
        <button class="key bull1" disabled={disabled} onClick={() => hit({ s: 25, m: 1 })}>25</button>
        <button class="key bull2" disabled={disabled} onClick={() => hit({ s: 25, m: 2 })}>Bull</button>
      </>}
      <button class="key miss" disabled={disabled} onClick={() => hit({ s: 0, m: 1 })}>Daneben</button>
      {onSpecial && <button class="key spec" disabled={disabled} onClick={onSpecial}><Sparkles size={18} />Spezial</button>}
      {onUndo && <button class="key undo" aria-label="Letzte Eingabe zurücknehmen" onClick={onUndo}><Delete size={24} /></button>}
    </>
  );
  return (
    <div class={`pad ${layout} mult${m}${onUndo ? '' : ' noundo'}`}>
      {layout === 'board' ? <Board onPick={hit} label="Scheibe zum Antippen" />
        : (layout === 'ring' ? RING : Array.from({ length: 20 }, (_, i) => i + 1)).map(Num)}
      {rest}
    </div>
  );
}
