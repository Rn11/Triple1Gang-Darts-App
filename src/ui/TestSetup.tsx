import { useState } from 'preact/hooks';
import { newLeg, startFor, type MatchView } from '../engine/match';
import type { Match } from '../engine/types';
import { profile, saveMatch } from '../store';
import { Sheet } from './bits';

const UNIT = { x01: 'Rest', dartpg: 'SP', killer: 'Leben', cricket: 'Punkte', atc: 'Zahl' };

/** Testspiel: Stand und Werfer frei setzen, um eine Lage gleich nachzustellen. Die Stände werden zu Vorgaben eines neuen Legs. */
export function TestSetup({ m, v, onClose }: { m: Match; v: MatchView; onClose: () => void }) {
  const { order } = m.legs[m.legs.length - 1];
  const { cfg } = m;
  const [first, setFirst] = useState(v.leg.current);
  const [score, setScore] = useState<Record<string, string>>(Object.fromEntries(order.map((p) => [p, String(v.leg.score[p])])));
  const start = () => {
    const handicaps = { ...cfg.handicaps };
    for (const p of order) {
      const now = v.leg.score[p];
      const typed = Math.round(Number(score[p]));
      const want = score[p].trim() && Number.isFinite(typed) ? Math.max(cfg.mode === 'cricket' ? 0 : 1, typed) : now;
      // Die Vorgabe zählt ab dem Startwert ohne Handicap, der je Modus und Klasse anders ist
      const had = cfg.handicaps[p]?.start ?? 0;
      handicaps[p] = { ...cfg.handicaps[p], start: had + want - startFor(cfg, p) };
    }
    const at = order.indexOf(first);
    const next = { ...cfg, handicaps };
    const { done: _done, ...rest } = m;
    const o = [...order.slice(at), ...order.slice(0, at)];
    saveMatch({ ...rest, cfg: next, players: o, legs: [newLeg(next, o)], last: Date.now() });
    onClose();
  };
  return (
    <Sheet title="Testspiel" onClose={onClose}>
      <p class="hint">Dieses Spiel zählt nirgends mit. Setz hier Stände, um eine Lage auszuprobieren. Das Spiel beginnt damit neu.</p>
      <div class="stack">
        {order.map((p) => <label key={p} class="field"><span>{profile(p).name}</span>
          <input inputMode="numeric" aria-label={`${UNIT[cfg.mode]} für ${profile(p).name}`} value={score[p]} onFocus={(e) => e.currentTarget.select()} onInput={(e) => setScore({ ...score, [p]: e.currentTarget.value })} /></label>)}
        <label class="field"><span>Wer wirft</span><select value={first} onChange={(e) => setFirst(e.currentTarget.value)}>{order.map((p) => <option key={p} value={p}>{profile(p).name}</option>)}</select></label>
      </div>
      <button class="primary" onClick={start}>Mit diesem Stand beginnen</button>
    </Sheet>
  );
}
