import { useMemo, useState } from 'preact/hooks';
import { PICKABLE, SPECIALS, dartLabel } from '../engine/board';
import { practiceStats, type Top } from '../engine/practice';
import { activeProfiles, useDb } from '../store';
import { Avatar, Page, Seg, byCount, go, num, pct, swap } from './bits';
import { Board } from './Board';
import { NthDart, Precise } from './Precise';
import { Tile } from './Stats';

const SPANS: [number, string][] = [[0, 'Insgesamt'], [365, '1 Jahr'], [30, '30 Tage'], [7, '7 Tage']];
/** Ab so vielen Darts auf ein Feld sagt die Quote etwas aus */
const MIN_AIMED = 10;

/** Statistik nur aus Trainings, getrennt von der aus Matches */
export function Practice({ player }: { player?: string }) {
  const { trainings, profiles } = useDb();
  const [span, setSpan] = useState(0);
  const list = useMemo(() => trainings.filter((t) => t.done && (!player || t.players[0] === player) && (!span || t.at >= Date.now() - span * 864e5)), [trainings, player, span]);
  const s = useMemo(() => practiceStats(list), [list]);
  const people = useMemo(() => activeProfiles().filter((p) => p.id === player || trainings.some((t) => t.done && t.players[0] === p.id)), [profiles, trainings, player]);
  const { scoring: a, checkout: c } = s;
  const fields = Object.entries(c.fields).sort((x, y) => +(y[1].of >= MIN_AIMED) - +(x[1].of >= MIN_AIMED) || y[1].hit / y[1].of - x[1].hit / x[1].of || y[1].of - x[1].of);
  const solid = fields.filter(([, f]) => f.of >= MIN_AIMED);
  const weak = solid[solid.length - 1];
  const named = Object.entries(a.named).sort(byCount);
  const specials = PICKABLE.map((n) => [SPECIALS[n], s.specials[n] ?? 0] as const).filter(([, n]) => n);
  const rate = (n: number, m: number) => { const f = c.fields[dartLabel({ s: n, m: m as 1 })]; return f ? 0.15 + 0.85 * (f.hit / f.of) : 0; };
  const top = (label: string, t: Top | undefined, show: (n: number) => string) => t && <button class="tile" onClick={() => go('drill-' + t.id)}><small>{label}</small><b>{show(t.value)}</b></button>;
  return (
    <Page title="Trainingsstatistik">
      <div class="chips who" role="radiogroup" aria-label="Spieler">
        <button role="radio" aria-checked={!player} onClick={() => swap('practice')}>Gesamt</button>
        {people.map((p) => <button key={p.id} role="radio" aria-checked={p.id === player} onClick={() => swap('practice-' + p.id)}><Avatar id={p.id} size={28} />{p.name}</button>)}
      </div>
      <Seg label="Zeitraum" value={span} options={SPANS} onChange={setSpan} />
      {!list.length ? <p class="empty">{trainings.some((t) => t.done && (!player || t.players[0] === player)) ? 'Kein beendetes Training in diesem Zeitraum.' : 'Sobald ein Training beendet ist, erscheinen hier die Zahlen dazu.'}</p> : <>
        <section><h2>Überblick</h2><div class="tiles">
          <Tile label="Trainings" value={num(list.length, 0)} sub={`${a.sessions} Scoring, ${c.sessions} Check-outs`} />
          <Tile label="Darts geworfen" value={num(s.darts, 0)} sub={`${num(s.misses, 0)} ohne Punkte (${pct({ hit: s.misses, of: s.darts })})`} />
        </div></section>
        {a.darts > 0 && <>
          <section><h2>Scoring</h2><div class="tiles">
            <Tile label="3-Dart-Average" value={num((a.points / a.darts) * 3, 2)} sub={`${num(a.points, 0)} Punkte in ${num(a.turns, 0)} Aufnahmen`} />
            {top('Bestes Training', a.best, (n) => num(n, 2))}
            {top('Beste Aufnahme', a.bestTurn, String)}
            <Tile label="Triple getroffen" value={pct({ hit: a.triples, of: a.darts })} sub={`${num(a.triples, 0)} von ${num(a.darts, 0)} Darts`} />
          </div>
            <table class="data bars"><tbody>{[60, 100, 140, 180].map((n) => <tr key={n}><th scope="row">{n === 180 ? '180' : `${n}+`}</th><td class="bar"><i style={{ width: `${(100 * a.over[n]) / a.turns}%` }} /></td><td>{a.over[n]}</td><td>{pct({ hit: a.over[n], of: a.turns })}</td></tr>)}</tbody></table>
            <NthDart all={a.nth} />
          </section>
          <Precise aim={a.aim} />
        </>}
        {c.check.of > 0 && <section><h2>Check-outs</h2><div class="tiles">
          <Tile label="Trefferquote" value={pct(c.check)} sub={`${num(c.check.hit, 0)} von ${num(c.check.of, 0)} Darts`} />
          <Tile label="Felder geschafft" value={pct({ hit: c.check.hit, of: c.turns })} sub={`${num(c.check.hit, 0)} von ${num(c.turns, 0)} Aufnahmen`} />
          {top('Bestes Training', c.best, (n) => `${num(n, 1)} %`)}
          {solid.length > 1 && <><Tile label="Stärkstes Feld" value={solid[0][0]} sub={pct(solid[0][1])} /><Tile label="Da geht noch was" value={weak[0]} sub={pct(weak[1])} /></>}
        </div>
          <table class="data bars"><thead><tr><th>Getroffen mit</th><th /><th>Treffer</th><th>Darts</th><th>Quote</th></tr></thead><tbody>{c.nth.map((r, i) => <tr key={i}><th scope="row">{i + 1}. Dart</th><td class="bar blue"><i style={{ width: `${r.of ? (100 * r.hit) / r.of : 0}%` }} /></td><td>{r.hit}</td><td>{r.of}</td><td>{pct(r)}</td></tr>)}</tbody></table>
          <div class="split"><Board heat={rate} label="Trefferquote je Feld" />
            <table class="data"><thead><tr><th>Feld</th><th>Treffer</th><th>Darts</th><th>Quote</th></tr></thead>
              <tbody>{fields.map(([f, x]) => <tr key={f}><th scope="row">{f}</th><td>{x.hit}</td><td>{x.of}</td><td>{pct(x)}</td></tr>)}</tbody></table></div>
          <p class="hint">Felder unter {MIN_AIMED} Darts stehen hinten.</p></section>}
        {named.length + specials.length > 0 && <section><h2>Besonderes</h2><table class="data"><tbody>{[...named, ...specials].map(([n, x]) => <tr key={n}><th scope="row">{n}</th><td>{x}</td></tr>)}</tbody></table></section>}
      </>}
      <p class="hint">Nur beendete Trainings. Sie zählen nicht zur Statistik der Matches, zu Titeln oder Rekorden.</p>
    </Page>
  );
}
