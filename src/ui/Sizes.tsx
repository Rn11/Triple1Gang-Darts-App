import { useMemo, useState } from 'preact/hooks';
import { demoMatch, demoPlayers } from '../demo';
import { dartLabel } from '../engine/board';
import { checkouts } from '../engine/checkout';
import { replay } from '../engine/match';
import { NORMAL, activeProfiles, db, samples, set, useDb, type Sizes as SizeSet } from '../store';
import { Page, Stepper } from './bits';
import { PadTurn, Scores, useSize, type Current } from './Game';
import { Pad } from './Pad';

const SIZES: [keyof SizeSet, string][] = [
  ['rest', 'Rest'], ['turn', 'Aktuelle Aufnahme'], ['last', 'Vorige Aufnahme'], ['info', 'Average und Darts'], ['name', 'Name'], ['way', 'Check-out-Weg'],
];

/** Größen einzeln verstellen. In der Layout-Vorschau steht das Bild daneben, sonst auf der Seite „Größen“. */
export function SizeSteppers() {
  const { settings: { size } } = useDb();
  return (
    <>
      {SIZES.map(([k, label]) => <Stepper key={k} label={label} value={size[k]} min={50} max={200} step={10} unit=" %" onChange={(n) => set({ size: { ...db.settings.size, [k]: n } })} />)}
      <p class="hint">100 % ist die berechnete Größe. Was größer wird, nimmt den anderen Zeilen Platz weg. Mehr, als auf den Bildschirm passt, geht nicht.</p>
      <button disabled={SIZES.every(([k]) => size[k] === NORMAL[k])} onClick={() => set({ size: NORMAL })}>Alles auf 100 %</button>
    </>
  );
}

const nothing = () => undefined;
/** Die Spielansicht mit Beispielwürfen in der Größe dieses Bildschirms, verkleinert auf `room` */
function Stage({ players, room }: { players: number; room: number }) {
  const { settings: s, profiles } = useDb();
  const m = useMemo(() => {
    samples.splice(0, samples.length, ...demoPlayers(players));
    // Eigene Namen, damit lange auffallen, aufgefüllt mit Beispielen
    const own = activeProfiles().map((p) => p.id);
    return demoMatch({ players, mode: 'x01', sets: false }, samples.map((p, i) => own[i] ?? p.id));
  }, [players, profiles]);
  const v = useMemo(() => replay(m), [m]);
  const { leg } = v;
  const turn = leg.turns[leg.turns.length - 1];
  const cur: Current = { p: turn.p, slots: 3, darts: turn.darts, values: [], sum: turn.scored, bust: false };
  const slim = s.turnAt === 'tile';
  const [w, h] = [innerWidth, innerHeight];
  const scale = Math.min(1, room / w, (h * (w > h ? 0.74 : 0.48)) / h);
  const [first, ...more] = checkouts(100, 2, 'double');
  return (
    <div class="screen" style={{ width: `${w * scale}px`, height: `${h * scale}px` }} aria-hidden="true" inert>
      <div class="real" style={{ width: `${w}px`, height: `${h}px`, transform: `scale(${scale})` }}>
        <div class="game x01">
          <header class="bar"><h1>501 Double Out<small>Leg 1</small></h1></header>
          <Scores m={m} v={v} order={m.players} cur={cur} still />
          <div class={`input${slim ? ' slim' : ''}`} style={{ '--way': String(s.size.way / 100) }}>
            {!slim && <PadTurn cur={cur} />}
            <div class="route"><b>{first.darts.map(dartLabel).join('  ')}</b>{more.slice(0, 2).map((r, i) => <span key={i}>{r.darts.map(dartLabel).join(' ')}</span>)}<em>Wege</em></div>
            <div class="padbox"><Pad layout={s.pad} under={s.under} perRow={s.perRow} onDart={nothing} onSpecial={nothing} onUndo={nothing} onBlank={nothing} blanks={1} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Sizes() {
  const { settings } = useDb();
  const [box, [room]] = useSize();
  const [players, setPlayers] = useState(() => Math.max(2, Math.min(16, settings.setup.players.length)));
  return (
    <Page title="Größen" wide>
      <div class="sizes">
        <div class="stagebox"><div ref={box}>{room > 0 && <Stage players={players} room={room} />}</div></div>
        <section>
          <Stepper label="Spieler in der Vorschau" value={players} min={1} max={16} onChange={setPlayers} />
          <SizeSteppers />
        </section>
      </div>
    </Page>
  );
}
