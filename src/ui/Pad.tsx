import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Delete, Lock, Sparkles } from 'lucide-preact';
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
  /** Anordnung „Wie die Scheibe“: 0, Spezial und Zurück stehen unter den Zahlen statt dazwischen */
  under?: boolean;
  /** Anordnung „Zahlenreihe“: 4 oder 5 Zahlen je Reihe */
  perRow?: 4 | 5;
  onDart: (d: Dart) => void;
  onSpecial?: () => void;
  onUndo?: () => void;
  /** Verbleibende Darts der Aufnahme: Triple + 0 trägt sie alle als Fehlwürfe ein */
  blanks?: number;
  onBlank?: () => void;
  disabled?: boolean;
  /** Hervorgehobene Zahlen (Cricket, Rund um die Uhr) */
  mark?: number[];
}

export function Pad({ layout, under, perRow, onDart, onSpecial, onUndo, blanks = 0, onBlank, disabled, mark }: Props) {
  const [m, setM] = useState<Mult>(1);
  const hit = (d: Dart) => {
    if (disabled) return;
    setM(1);
    buzz();
    onDart(d);
  };
  const zeros = m === 3 && !!onBlank && blanks > 1;
  const miss = () => {
    if (!zeros) return hit({ s: 0, m: 1 });
    if (disabled) return;
    setM(1);
    buzz();
    onBlank!();
  };
  const bull = () => { if (m < 3) hit({ s: 25, m }); };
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
        else if (s === 25) bull();
        else if (s === 0) miss();
        else if (s <= 20) hit({ s, m });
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
        <button class={`key ${m === 2 ? 'bull2' : 'bull1'}`} disabled={disabled || m === 3} aria-label={m === 2 ? 'Double 25' : m === 3 ? '25, kein Triple möglich' : '25'} onClick={bull}>
          {m === 3 ? <Lock size=".8em" /> : m === 2 && <small>D</small>}25</button>
        {mod(2, 'Double')}
        {mod(3, 'Triple')}
      </>}
      <button class="key miss" disabled={disabled} onClick={miss} aria-label={zeros ? `${blanks} Fehlwürfe` : '0, kein Treffer'}>{!zeros ? <b class="nil">0</b> : blanks === 3 ? <b>Triple 0</b> : <b>{blanks}x 0</b>}</button>
      {layout === 'board' && onBlank && <button class="key miss" disabled={disabled || blanks < 2} onClick={() => { buzz(); onBlank(); }}>{blanks === 2 ? '2x 0' : 'Triple 0'}</button>}
      {onSpecial && <button class="key spec" disabled={disabled} onClick={onSpecial}><Sparkles size="1.2em" />Spezial</button>}
      {onUndo && <button class="key undo" aria-label="Letzte Eingabe zurücknehmen" onClick={onUndo}><Delete size="1.1em" /></button>}
    </>
  );
  return (
    <div class={`pad ${layout}${under && layout === 'ring' ? ' under' : ''}${perRow === 4 && layout === 'rows' ? ' four' : ''} mult${m}${onUndo ? '' : ' noundo'}${onBlank ? ' blanks' : ''}`}>
      {layout === 'board' ? <Board onPick={hit} label="Scheibe zum Antippen" />
        : (layout === 'ring' ? RING : Array.from({ length: 20 }, (_, i) => i + 1)).map(Num)}
      {rest}
    </div>
  );
}
