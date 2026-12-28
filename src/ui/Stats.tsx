import { useMemo, useState } from 'preact/hooks';
import { BookOpen, ChartLine } from 'lucide-preact';
import { SPECIALS, type Special } from '../engine/board';
import { average, computeStats, form, FINISHES, GOOD, GOOD_FROM, OVER, type Best, type Stats } from '../engine/stats';
import type { Match } from '../engine/types';
import { profile, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, byCount, day, go, num, pct, swap } from './bits';
import { Board } from './Board';
import { Filters, useFilters } from './Filters';
import { describe } from './Game';
import { LineChart } from './LineChart';

export function Tile({ label, value, sub, best }: { label: string; value: string; sub?: string; best?: Best }) {
  const body = <><small>{label}</small><b>{value}</b>{sub && <i>{sub}</i>}</>;
  return best ? <button class="tile" onClick={() => go('game-' + best.match)}>{body}</button> : <div class="tile">{body}</div>;
}

export function MatchList({ list }: { list: Match[] }) {
  return (
    <ul class="rows">{list.map((m) => { const won = winnerOf(m) ?? ''; return (
      <li key={m.id}><button onClick={() => go('game-' + m.id)}><Avatar id={won} /><span>{profile(won).name} gewinnt{m.players.length > 1 && ` gegen ${m.players.filter((p) => p !== won).map((p) => profile(p).name).join(', ')}`}<small>{day(m.done!)}, {describe(m)}</small></span></button></li>); })}
    </ul>
  );
}

const COLS = ['Feld', 'Treffer', 'Single', 'Double', 'Triple'] as const;
/** Trefferzahlen und Anteile aller Felder, sortierbar über die Spaltenköpfe */
function FieldTable({ s }: { s: Stats }) {
  const [by, setBy] = useState<{ col: number; share: boolean }>({ col: 1, share: false });
  const rows = Object.entries(s.fields).map(([n, c]) => {
    const sum = c[0] + c[1] + c[2];
    return { n: Number(n), c: [Number(n), sum, ...c], sum };
  });
  // Bei Double und Triple zählt der Anteil an den Treffern im selben Feld, bei Treffer der an allen Darts
  const share = (r: (typeof rows)[number], col: number) => (col === 1 ? r.sum / s.darts : r.c[col] / r.sum);
  const key = (r: (typeof rows)[number]) => (by.share && by.col ? share(r, by.col) : r.c[by.col]);
  rows.sort((a, b) => key(b) - key(a) || b.sum - a.sum || b.n - a.n);
  return (
    <>
      <div class="seg" role="radiogroup" aria-label="Sortieren nach">
        <button role="radio" aria-checked={!by.share} onClick={() => setBy({ ...by, share: false })}>Nach Anzahl</button>
        <button role="radio" aria-checked={by.share} onClick={() => setBy({ col: by.col || 1, share: true })}>Nach Anteil</button>
      </div>
      <div class="scroll"><table class="data fields"><thead><tr>{COLS.map((name, i) => (
        <th key={name} aria-sort={by.col === i ? 'descending' : undefined}><button onClick={() => setBy({ col: i, share: i ? by.share : false })}>{name}{by.col === i && ' ▾'}</button></th>))}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.n}><th scope="row">{r.n === 25 ? 'Bull' : r.n}</th>
          {[1, 2, 3, 4].map((i) => <td key={i}>{r.n === 25 && i === 4 ? '–' : <>{r.c[i]}<small>{pct({ hit: r.c[i], of: i === 1 ? s.darts : r.sum })}</small></>}</td>)}</tr>)}</tbody>
      </table></div>
      <p class="hint">Tippe auf einen Spaltenkopf zum Sortieren. Treffer: Anteil an allen Darts. Single, Double und Triple: Anteil an den Treffern in diesem Feld.</p>
    </>
  );
}

export function Statistics({ player }: { player?: string }) {
  const { matches, profiles } = useDb();
  const { match, ...filters } = useFilters();
  const list = useMemo(() => matches.filter((m) => m.done && match(m) && (!player || m.players.includes(player))), [matches, match, player]);
  const s = useMemo(() => computeStats(list, player, viewOf), [list, player]);
  const points = useMemo(() => (player ? form(list, [player], 20, viewOf) : []), [list, player]);
  const blanks = s.blank.scoring + s.blank.finish;
  const gag = s.gag106.reduce((a, b) => a + b, 0);
  const most = Math.max(1, ...Object.values(s.fields).flat());
  const x = s.x01.turns > 0;
  const overBust = OVER.some((n) => s.overBust[n] > 0);
  const q = (n: number, of: number) => pct({ hit: n, of });
  const wrong = Object.entries(s.wrong).sort(byCount);
  const wrongs = wrong.reduce((a, [, c]) => a + c, 0);
  const checks = Object.entries(s.checks).sort(byCount);
  const rated = Math.max(1, list.reduce((n, m) => n + (m.cfg.mode !== 'x01' ? 0 : player ? 1 : m.players.length), 0));
  return (
    <Page title="Statistiken">
      <div class="chips who" role="radiogroup" aria-label="Spieler">
        <button role="radio" aria-checked={!player} onClick={() => swap('stats')}>Gesamt</button>
        {profiles.filter((p) => !p.gone || p.id === player).map((p) => <button key={p.id} role="radio" aria-checked={p.id === player} onClick={() => swap('stats-' + p.id)}><Avatar id={p.id} size={28} />{p.name}</button>)}
      </div>
      <div class="seg">
        {profiles.filter((p) => !p.gone).length > 1 && <button onClick={() => go('compare')}><ChartLine size={20} />Vergleich</button>}
        <button onClick={() => go('records')}><BookOpen size={20} />Rekordbuch</button>
      </div>
      <Filters {...filters} />
      {!list.length ? <p class="empty">{matches.some((m) => m.done) ? 'Keine Matches mit diesen Filtern.' : 'Sobald ein Match beendet ist, erscheinen hier die Zahlen dazu.'}</p> : <>
        <section><h2>Bilanz</h2><div class="tiles">
          {player ? <>
            <Tile label="Matches gewonnen" value={pct(s.matches)} sub={`${s.matches.hit} Siege, ${s.matches.of - s.matches.hit} Niederlagen`} />
            <Tile label="Sätze gewonnen" value={pct(s.sets)} sub={`${s.sets.hit} von ${s.sets.of}`} />
            <Tile label="Legs gewonnen" value={pct(s.legs)} sub={`${s.legs.hit} von ${s.legs.of}`} />
          </> : <><Tile label="Matches" value={String(list.length)} /><Tile label="Sätze" value={String(s.sets.hit)} /><Tile label="Legs" value={String(s.legs.hit)} /></>}
          <Tile label="Darts geworfen" value={num(s.darts, 0)} sub={`${q(s.misses, s.darts)} ohne Punkte`} />
          <Tile label="Triple 0 (drei Fehlwürfe)" value={String(blanks)} sub={x ? `davon ${s.blank.finish} beim Checken` : `${q(blanks, s.fullTurns)} der Aufnahmen`} />
        </div></section>
        {x && <>
          <section><h2>Averages (X01)</h2><div class="tiles">
            <Tile label="3-Dart-Average" value={num(average(s.x01), 2)} />
            <Tile label="First 3" value={num(average(s.first3), 2)} />
            <Tile label="First 9" value={num(average(s.first9), 2)} />
            <Tile label="Bestes Match" value={num(s.bestMatch?.value, 2)} sub={`im Schnitt ${num(s.avgMatch, 2)}`} best={s.bestMatch} />
            <Tile label="Bester Satz" value={num(s.bestSet?.value, 2)} sub={`im Schnitt ${num(s.avgSet, 2)}`} best={s.bestSet} />
            <Tile label="Bestes gewonnenes Leg" value={num(s.bestLeg?.value, 2)} sub={`im Schnitt ${num(s.avgLeg, 2)}`} best={s.bestLeg} />
          </div></section>
          {player && points.length > 1 && <section><h2>Average im Verlauf (X01)</h2><LineChart points={points} series={[{ id: player, color: 'var(--s1)' }]} /></section>}
          <section><h2>Gute Matches (X01)</h2><table class="data bars"><tbody>
            {GOOD.map((n) => <tr key={n}><th scope="row">Average {n}+</th><td class="bar"><i style={{ width: `${(100 * s.good[n]) / rated}%` }} /></td><td>{s.good[n]}</td><td>{q(s.good[n], rated)}</td></tr>)}
          </tbody></table><p class="hint">Als gutes Match zählt ein Average ab {GOOD_FROM}, das sind umgerechnet etwa 30 Darts für 501.</p></section>
          <section><h2>Hohe Aufnahmen</h2><table class="data bars"><tbody>
            {OVER.map((n) => <tr key={n}><th scope="row">{n === 180 ? '180' : `${n}+`}</th><td class="bar"><i style={{ width: `${(100 * s.over[n]) / s.x01.turns}%` }} /></td><td>{s.over[n]}</td><td>{q(s.over[n], s.x01.turns)}</td>{overBust && <td>{s.overBust[n] > 0 && `+${s.overBust[n]} überworfen`}</td>}</tr>)}
          </tbody></table></section>
          <section><h2>Check-out</h2><div class="tiles">
            <Tile label="Check-out-Quote" value={pct(s.checkout)} sub={`${s.checkout.hit} von ${s.checkout.of} Darts`} />
            <Tile label="Höchstes Finish" value={num(s.highestCheckout?.value, 0)} best={s.highestCheckout} />
            <Tile label="Kürzestes Leg" value={s.shortestLeg ? `${s.shortestLeg.value} Darts` : '–'} sub={([['301', s.short301], ['501', s.short501], ['701', s.short701]] as const).filter((x) => x[1]).map(([k, b]) => `${k}: ${b!.value}`).join(', ')} best={s.shortestLeg} />
            <Tile label="Mit dem dritten Dart" value={String(s.finish3)} sub={`von ${s.checkout.hit} Checks`} />
            <Tile label="Falsches Double" value={String(wrongs)} sub={wrong.slice(0, 2).map(([n, c]) => `${n} ${c}x`).join(', ')} />
            <Tile label="Gelegt" value={pct(s.setup)} sub={`${s.setup.hit} von ${s.setup.of}`} />
            <Tile label="Korrigiert" value={pct(s.fix)} sub={`${s.fix.hit} von ${s.fix.of}`} />
            <Tile label="Überworfen" value={q(s.busts, s.x01.turns)} sub={`${s.busts} Aufnahmen`} />
          </div><p class="hint">Gelegt: Aufnahme ab höchstens 170 Rest, nach der ein Finish mit einem Dart steht. Triple 0 beim Checken: Der Spieler stand schon auf einem Finish mit einem Dart. Korrigiert: Finish verfehlt, aber in derselben Aufnahme wieder eines gestellt oder gecheckt. Falsches Double: Ein Double stand zum Check bereit, getroffen wurde ein anderes.</p>
            {wrong.length > 2 && <details><summary>Alle falschen Doubles</summary><table class="data"><tbody>{wrong.map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td></tr>)}</tbody></table></details>}</section>
          {s.checkout.hit > 0 && <section><h2>Finishes</h2><table class="data bars"><tbody>
            {FINISHES.map((n) => <tr key={n}><th scope="row">{n}+</th><td class="bar blue"><i style={{ width: `${(100 * s.finishes[n]) / s.checkout.hit}%` }} /></td><td>{s.finishes[n]}</td><td>{q(s.finishes[n], s.checkout.hit)}</td></tr>)}
          </tbody></table>
            {checks.length > 0 && <table class="data"><tbody>{checks.map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td><td>{q(c, s.checkout.hit)} der Checks</td></tr>)}</tbody></table>}</section>}
        </>}
        {s.mpr.rounds > 0 && <section><h2>Cricket</h2><div class="tiles"><Tile label="Marks pro Runde" value={num(s.mpr.marks / s.mpr.rounds, 2)} /></div></section>}
        <section><h2>Felder</h2><div class="split">
          <Board heat={(n, m) => Math.sqrt((s.fields[n]?.[m - 1] ?? 0) / most)} label="Trefferkarte: je heller, desto mehr Treffer" />
          <table class="data"><thead><tr><th>Main Scoring</th><th>Treffer</th><th>Triple</th><th>Ø Punkte</th></tr></thead><tbody>
            {[20, 19, 18].map((n) => { const c = s.fields[n] ?? [0, 0, 0]; const sum = c[0] + c[1] + c[2];
              return <tr key={n}><th scope="row">{n}</th><td>{sum}</td><td>{q(c[2], sum)}</td><td>{num(sum ? (n * (c[0] + 2 * c[1] + 3 * c[2])) / sum : undefined)}</td></tr>; })}
          </tbody></table></div>
          {s.darts > s.misses && <FieldTable s={s} />}</section>
        <section><h2>Spezielle Würfe</h2>
          {!Object.keys(s.named).length && !Object.keys(s.specials).length && !s.littler.of && !gag && !s.quasi106 && !s.tactical ? <p class="hint">Noch keine Chips, Tonnen oder Abpraller.</p>
            : <table class="data"><tbody>
              {s.littler.of > 0 && <tr><th scope="row">Littler (Tops verfehlt, sofort D10)</th><td>{s.littler.hit}</td><td>von {s.littler.of} Versuchen</td></tr>}
              {gag > 0 && <tr><th scope="row">106 über D8, D25, D20<small>nur D8: {s.gag106[1]}, D8 + D25: {s.gag106[2]}</small></th><td>{s.gag106[3]}</td><td>von {gag} {gag === 1 ? 'Versuch' : 'Versuchen'}</td></tr>}
              {s.quasi106 > 0 && <tr><th scope="row">Quasi 106 (über zwei Aufnahmen)</th><td>{s.quasi106}</td><td /></tr>}
              {s.tactical > 0 && <tr><th scope="row">Taktische Null</th><td>{s.tactical}</td><td>{q(s.tactical, s.x01.turns)} der Aufnahmen</td></tr>}
              {Object.entries(s.named).sort(byCount).map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td><td>{q(c, s.fullTurns)} der Aufnahmen</td></tr>)}
              {(Object.entries(s.specials) as [Special, number][]).sort(byCount).map(([n, c]) => <tr key={n}><th scope="row">{SPECIALS[n]}{n === 'oops' && ' (Huch, Ups, Scheiße)'}{n === 'hole' && ` (${Object.entries(s.holes).map(([h, k]) => (k > 1 ? `${h} ${k}x` : h)).join(', ')})`}</th><td>{c}</td><td>{q(c, s.darts)} der Darts</td></tr>)}
            </tbody></table>}</section>
        <section><h2>Letzte Matches</h2><MatchList list={[...list].sort((a, b) => b.done! - a.done!).slice(0, 10)} /><button onClick={() => go('matches')}>Alle Matches</button></section>
      </>}
    </Page>
  );
}
