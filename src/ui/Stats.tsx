import { useMemo, useState } from 'preact/hooks';
import { BookOpen, ChartLine } from 'lucide-preact';
import { PICKABLE, SPECIALS, dartLabel } from '../engine/board';
import { average, computeStats, form, FINISHES, GOOD, GOOD_FROM, OVER, wrongs, type Best, type Rate, type Stats } from '../engine/stats';
import type { Match } from '../engine/types';
import { counts, profile, ratedMatches, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, Seg, byCount, day, go, num, pct, swap } from './bits';
import { Board } from './Board';
import { Filters, useFilters } from './Filters';
import { describe } from './Game';
import { Favourites, NthDart, Precise, Tries } from './Precise';
import { LineChart } from './LineChart';
import { sinceHint } from './Since';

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

/** Verteilung aller Darts auf die Felder, auf Wunsch nach Single, Double und Triple getrennt */
function Spread({ s }: { s: Stats }) {
  const [split, setSplit] = useState(false);
  const [byShare, setByShare] = useState(true);
  const rows = Object.entries(s.fields).flatMap(([k, c]) => {
    const n = Number(k);
    if (!split) return [{ n, m: 0, name: n === 25 ? 'Bull' : k, hits: c[0] + c[1] + c[2] }];
    return ([3, 2, 1] as const).map((m) => ({ n, m, name: dartLabel({ s: n, m }), hits: c[m - 1] })).filter((r) => r.hits);
  });
  if (s.misses) rows.push({ n: 0, m: 0, name: 'Kein Treffer', hits: s.misses });
  rows.sort((a, b) => (byShare && b.hits - a.hits) || b.n - a.n || b.m - a.m);
  const most = Math.max(...rows.map((r) => r.hits));
  return (
    <>
      <Seg label="Felder" value={split ? 1 : 0} options={[[0, 'Je Zahl'], [1, 'Single, Double, Triple getrennt']]} onChange={(x) => setSplit(!!x)} />
      <Seg label="Sortieren" value={byShare ? 1 : 0} options={[[1, 'Nach Verteilung'], [0, 'Nach Zahl']]} onChange={(x) => setByShare(!!x)} />
      <table class="data bars"><tbody>{rows.map((r) => (
        <tr key={r.name}><th scope="row">{r.name}</th><td class="bar"><i style={{ width: `${(100 * r.hits) / most}%` }} /></td><td>{num(r.hits, 0)}</td><td>{pct({ hit: r.hits, of: s.darts })}</td></tr>))}</tbody></table>
      <p class="hint">Anteil an allen {num(s.darts, 0)} geworfenen Darts, zusammen 100 %.</p>
    </>
  );
}

const nth = (points: number[], darts: number[]) => points.map((n, i) => ({ points: n, darts: darts[i] }));
const checkCount = (n: number) => `${n} ${n === 1 ? 'Check' : 'Checks'}`;
/** Ab so vielen Darts auf ein Feld sagt die Quote etwas aus */
const MIN_AIMED = 10;
/** Check-out-Quote je Feld */
function CheckFields({ s }: { s: Stats }) {
  const [byRate, setByRate] = useState(false);
  const rows = Object.entries(s.aimed).map(([name, of]) => ({ name, of, hit: s.checkedOn[name] ?? 0 }));
  const often = (a: Rate, b: Rate) => b.hit - a.hit || a.of - b.of;
  const better = (a: Rate, b: Rate) => +(b.of >= MIN_AIMED) - +(a.of >= MIN_AIMED) || b.hit / b.of - a.hit / a.of || b.of - a.of;
  const [fav] = [...rows].sort(often);
  const [best] = [...rows].sort(better);
  rows.sort(byRate ? better : often);
  return (
    <section><h2>Check-out-Felder</h2>
      <div class="tiles">
        {fav.hit > 0 && <Tile label="Meiste Checks" value={fav.name} sub={`${checkCount(fav.hit)}, ${pct(fav)}`} />}
        {best.of >= MIN_AIMED && best.hit > 0 && <Tile label="Beste Quote" value={best.name} sub={`${pct(best)}, ${best.hit} von ${best.of} Darts`} />}
      </div>
      <Seg label="Sortieren" value={byRate ? 1 : 0} options={[[0, 'Nach Checks'], [1, 'Nach Quote']]} onChange={(x) => setByRate(!!x)} />
      <table class="data bars"><thead><tr><th>Feld</th><th /><th>Checks</th><th>Darts</th><th>Quote</th></tr></thead><tbody>{rows.map((r) => (
        <tr key={r.name}><th scope="row">{r.name}</th><td class="bar blue"><i style={{ width: `${(100 * r.hit) / r.of}%` }} /></td><td>{r.hit}</td><td>{r.of}</td><td>{pct(r)}</td></tr>))}</tbody></table>
      <p class="hint">Darts: So oft stand dieses Feld zum Check bereit. Bei einem Fehlwurf nimmt die App das übliche Feld an, bei 32 Rest also die D16. Felder unter {MIN_AIMED} Darts stehen bei der Quote hinten.</p>
    </section>
  );
}

/** Wie oft was geworfen wurde, mit Anteil an allen Darts */
function Totals({ s }: { s: Stats }) {
  const at = (n: number, m: number) => s.fields[n]?.[m - 1] ?? 0;
  const all = (m: number) => Object.values(s.fields).reduce((a, c) => a + c[m - 1], 0);
  const rows: [string, number][] = [
    ...[20, 19, 18, 17].map((n): [string, number] => ['T' + n, at(n, 3)]), ['T20 und T19 zusammen', at(20, 3) + at(19, 3)],
    ['Alle Triples', all(3)], ['Alle Doubles', all(2)], ['D25 (Bullseye)', at(25, 2)], ['25', at(25, 1)], ['Kein Treffer', s.misses],
  ];
  return (
    <section><h2>Totale</h2><div class="tiles">
      <Tile label="Geworfene Punkte" value={num(s.thrown, 0)} sub="alle Darts zusammen" />
      {s.x01.turns > 0 && <Tile label="Überworfene Punkte (X01)" value={num(s.bustPoints, 0)} sub={`in ${num(s.busts, 0)} Aufnahmen`} />}
      <Tile label="Geworfene Strecke" value={`${num((s.darts * 2.37) / 1000, 1)} km`} sub="2,37 m pro Dart" />
    </div>
      <table class="data"><thead><tr><th>Wurf</th><th>Anzahl</th><th>Anteil an allen Darts</th></tr></thead>
        <tbody>{rows.map(([name, n]) => <tr key={name}><th scope="row">{name}</th><td>{num(n, 0)}</td><td>{pct({ hit: n, of: s.darts })}</td></tr>)}</tbody></table>
    </section>
  );
}

const COLS = ['Feld', 'Treffer', 'Single', 'Double', 'Triple'] as const;
/** Single, Double und Triple innerhalb jeder Zahl, sortierbar über die Spaltenköpfe */
function FieldTable({ s }: { s: Stats }) {
  const [by, setBy] = useState(1);
  const rows = Object.entries(s.fields).map(([n, c]) => {
    const sum = c[0] + c[1] + c[2];
    return { n: Number(n), c: [Number(n), sum, ...c], sum };
  });
  rows.sort((a, b) => b.c[by] - a.c[by] || b.sum - a.sum || b.n - a.n);
  return (
    <>
      <div class="scroll"><table class="data fields"><thead><tr>{COLS.map((name, i) => (
        <th key={name} aria-sort={by === i ? 'descending' : undefined}><button onClick={() => setBy(i)}>{name}{by === i && ' ▾'}</button></th>))}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.n}><th scope="row">{r.n === 25 ? 'Bull' : r.n}</th>
          {[1, 2, 3, 4].map((i) => <td key={i}>{r.n === 25 && i === 4 ? '–' : <>{r.c[i]}<small>{pct({ hit: r.c[i], of: i === 1 ? s.darts : r.sum })}</small></>}</td>)}</tr>)}</tbody>
      </table></div>
      <p class="hint">Tippe auf einen Spaltenkopf zum Sortieren. Treffer: Anteil an allen Darts. Single, Double und Triple: Anteil an den Treffern in diesem Feld.</p>
    </>
  );
}

export function Statistics({ player }: { player?: string }) {
  const { profiles } = useDb();
  const matches = ratedMatches();
  const guest = !!player && !counts(player);
  const { match, ...filters } = useFilters();
  const list = useMemo(() => (guest ? [] : matches.filter((m) => match(m) && (player ? m.players.includes(player) : m.players.some(counts)))), [matches, profiles, match, player]);
  const s = useMemo(() => computeStats(list, player ?? counts, viewOf), [list, player]);
  const points = useMemo(() => (player ? form(list, [player], 20, viewOf) : []), [list, player]);
  // Wer aussteigt, spielt das Match danach nicht mit, darum nicht aus computeStats
  const quits = guest ? 0 : matches.filter((m) => m.quit && match(m) && (player ? m.quit === player : counts(m.quit))).length;
  const gag = s.gag106.reduce((a, b) => a + b, 0);
  const most = Math.max(1, ...Object.values(s.fields).flat());
  const x = s.x01.turns > 0;
  const overBust = OVER.some((n) => s.overBust[n] > 0);
  const q = (n: number, of: number) => pct({ hit: n, of });
  const wrong = Object.entries(s.wrong).sort(byCount);
  const wrongTile = (label: string, ring: 'D' | 'T') => <Tile label={label} value={String(wrongs(s, ring))} sub={wrong.filter(([n]) => n[0] === ring).slice(0, 2).map(([n, c]) => `${n} ${c}x`).join(', ')} />;
  const checks = Object.entries(s.checks).sort(byCount);
  const bulls = Object.entries(s.bulls);
  const allBulls = bulls.reduce((n, [, c]) => n + c, 0);
  const rated = Math.max(1, list.reduce((n, m) => n + (m.cfg.mode !== 'x01' ? 0 : player ? 1 : m.players.filter(counts).length), 0));
  return (
    <Page title="Statistiken">
      <div class="chips who" role="radiogroup" aria-label="Spieler">
        <button role="radio" aria-checked={!player} onClick={() => swap('stats')}>Gesamt</button>
        {profiles.filter((p) => (!p.gone && !p.guest) || p.id === player).map((p) => <button key={p.id} role="radio" aria-checked={p.id === player} onClick={() => swap('stats-' + p.id)}><Avatar id={p.id} size={28} />{p.name}</button>)}
      </div>
      <div class="seg">
        {profiles.filter((p) => !p.gone && !p.guest).length > 1 && <button onClick={() => go('compare')}><ChartLine size={20} />Vergleich</button>}
        <button onClick={() => go('records')}><BookOpen size={20} />Rekordbuch</button>
      </div>
      <Filters {...filters} />
      {sinceHint()}
      {guest ? <p class="empty">{profile(player).name} zählt nicht zur Statistik. Das lässt sich im Profil unter „Profil bearbeiten“ ändern, dann zählen auch alle bisherigen Matches wieder.</p> : !list.length ? <p class="empty">{matches.length ? 'Keine Matches mit diesen Filtern.' : 'Sobald ein Match beendet ist, erscheinen hier die Zahlen dazu.'}</p> : <>
        <section><h2>Bilanz</h2><div class="tiles">
          {player ? <>
            <Tile label="Matches gewonnen" value={pct(s.matches)} sub={`${s.matches.hit} Siege, ${s.matches.of - s.matches.hit} Niederlagen`} />
            <Tile label="Sätze gewonnen" value={pct(s.sets)} sub={`${s.sets.hit} von ${s.sets.of}`} />
            <Tile label="Legs gewonnen" value={pct(s.legs)} sub={`${s.legs.hit} von ${s.legs.of}`} />
            {s.bull.of > 0 && <Tile label="Ausbullen gewonnen" value={String(s.bull.won)} sub={`von ${s.bull.of} (${q(s.bull.won, s.bull.of)}), im Schnitt Platz ${num(s.bull.places / s.bull.of)}`} />}
          </> : <><Tile label="Matches" value={String(list.length)} /><Tile label="Sätze" value={String(s.sets.hit)} /><Tile label="Legs" value={String(s.legs.hit)} /></>}
          <Tile label="Darts geworfen" value={num(s.darts, 0)} sub={`${num(s.misses, 0)} ohne Punkte (${q(s.misses, s.darts)})`} />
          <Tile label="Triple 0 (drei Fehlwürfe)" value={String(s.blank.scoring)} sub={s.blank.finish ? `beim Punkten, dazu ${s.blank.finish} beim Checken` : `${q(s.blank.scoring, s.fullTurns)} der Aufnahmen`} />
          {quits > 0 && <Tile label="Ragequits" value={String(quits)} sub="höchster Rest und dann weg" />}
          {x && <Tile label="Taktische Nullen (X01)" value={num(s.tactical, 0)} sub={`${q(s.tactical, s.x01.turns)} der Aufnahmen`} />}
        </div>{x && <p class="hint">Taktische Null: Eine oder zwei Nullen in einer Aufnahme ab 171 Rest. Zählt immer, auch wenn kein Effekt kommt.</p>}</section>
        {x && <>
          <section><h2>Averages (X01)</h2><div class="tiles">
            <Tile label="3-Dart-Average" value={num(average(s.x01), 2)} sub={`${num(s.x01.points, 0)} Punkte in ${num(s.x01.turns, 0)} Aufnahmen`} />
            <Tile label="First 3" value={num(average(s.first3), 2)} />
            <Tile label="First 9" value={num(average(s.first9), 2)} />
            <Tile label="Bestes Match" value={num(s.bestMatch?.value, 2)} sub={`im Schnitt ${num(s.avgMatch, 2)}`} best={s.bestMatch} />
            <Tile label="Bester Satz" value={num(s.bestSet?.value, 2)} sub={`im Schnitt ${num(s.avgSet, 2)}`} best={s.bestSet} />
            <Tile label="Bestes gewonnenes Leg" value={num(s.bestLeg?.value, 2)} sub={`im Schnitt ${num(s.avgLeg, 2)}`} best={s.bestLeg} />
          </div>
            <h3>Erster, zweiter und dritter Dart</h3>
            <NthDart all={nth(s.nth.points, s.nth.darts)} high={nth(s.nth.highPoints, s.nth.highDarts)} />
            <p class="hint">Darts überworfener Aufnahmen zählen wie beim Average mit 0 Punkten. Ab 171 Rest wird nur gepunktet, das zeigt den reinen Wurf ohne Legen und Checken.</p></section>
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
            {wrongTile('Falsches Double', 'D')}
            {wrongs(s, 'T') > 0 && wrongTile('Falsches Triple', 'T')}
            {s.lay.of > 0 && <Tile label="Single zum Legen" value={pct(s.lay)} sub={`${s.lay.hit} von ${s.lay.of} Darts`} />}
            <Tile label="Gelegt" value={pct(s.setup)} sub={`${s.setup.hit} von ${s.setup.of}`} />
            <Tile label="Korrigiert" value={pct(s.fix)} sub={`${s.fix.hit} von ${s.fix.of}`} />
            <Tile label="Überworfen" value={q(s.busts, s.x01.turns)} sub={`${s.busts} Aufnahmen`} />
          </div><p class="hint">Gelegt: Aufnahme ab höchstens 170 Rest, nach der ein Finish mit einem Dart steht. Triple 0 beim Checken: Aufnahme ab höchstens 60 Rest. Korrigiert: Finish verfehlt, aber in derselben Aufnahme wieder eines gestellt oder gecheckt. Falsches Double: Ein Double stand zum Check bereit, getroffen wurde das direkt daneben. Auch beim ersten Dart eines Double-Double zählt das Nachbarfeld, etwa D1 statt D20 bei 80 Rest.{wrongs(s, 'T') > 0 && ' Falsches Triple: bei Master Out das Nachbarfeld, etwa T1 statt T20 bei 60 Rest.'} Single zum Legen: Eine Single hätte ein Finish gestellt, etwa die 9 bei 25 Rest.</p>
            {wrong.length > 2 && <details><summary>Alle falschen Doubles und Triples</summary><table class="data"><tbody>{wrong.map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td></tr>)}</tbody></table></details>}</section>
          <Tries s={s} />
          {s.checkout.of > 0 && <CheckFields s={s} />}
          <Favourites s={s} />
          <Precise aim={s.aim} x01 />
          {s.checkout.hit > 0 && <section><h2>Finishes</h2><table class="data bars"><tbody>
            {FINISHES.map((n) => <tr key={n}><th scope="row">{n}+</th><td class="bar blue"><i style={{ width: `${(100 * s.finishes[n]) / s.checkout.hit}%` }} /></td><td>{s.finishes[n]}</td><td>{q(s.finishes[n], s.checkout.hit)}</td></tr>)}
          </tbody></table>
            {(checks.length > 0 || bulls.length > 0) && <table class="data"><tbody>{checks.map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td><td>{q(c, s.checkout.hit)} der Checks</td></tr>)}
              {bulls.length > 0 && <tr><th scope="row">Nur mit Bulls<small>{bulls.map(([n, c]) => `${n}: ${c}x`).join(', ')}</small></th><td>{allBulls}</td><td>{q(allBulls, s.checkout.hit)} der Checks</td></tr>}</tbody></table>}</section>}
        </>}
        {s.mpr.rounds > 0 && <section><h2>Cricket</h2><div class="tiles"><Tile label="Marks pro Runde" value={num(s.mpr.marks / s.mpr.rounds, 2)} /></div></section>}
        <Totals s={s} />
        <section><h2>Verteilung</h2><div class="split">
          <Board heat={(n, m) => Math.sqrt((s.fields[n]?.[m - 1] ?? 0) / most)} label="Trefferkarte: je heller, desto mehr Treffer" />
          <table class="data"><thead><tr><th>Main Scoring</th><th>Treffer</th><th>Triple</th><th>Ø Punkte</th></tr></thead><tbody>
            {[20, 19, 18].map((n) => { const c = s.fields[n] ?? [0, 0, 0]; const sum = c[0] + c[1] + c[2];
              return <tr key={n}><th scope="row">{n}</th><td>{sum}</td><td>{c[2]} ({q(c[2], sum)})</td><td>{num(sum ? (n * (c[0] + 2 * c[1] + 3 * c[2])) / sum : undefined)}</td></tr>; })}
          </tbody></table></div>
          {s.darts > 0 && <Spread s={s} />}
          {s.darts > s.misses && <details><summary>Single, Double und Triple innerhalb jeder Zahl</summary><FieldTable s={s} /></details>}</section>
        <section><h2>Besondere Aufnahmen</h2>
          {!Object.keys(s.named).length && !s.littler.of && !gag && !s.quasi106 && !s.tactical ? <p class="hint">Noch keine Chips, Tonnen oder Shanghais.</p>
            : <table class="data"><tbody>
              {s.littler.of > 0 && <tr><th scope="row">Littler (Tops verfehlt, sofort D10)</th><td>{s.littler.hit}</td><td>von {s.littler.of} Versuchen</td></tr>}
              {gag > 0 && <tr><th scope="row">106 über D8, D25, D20<small>nur D8: {s.gag106[1]}, D8 + D25: {s.gag106[2]}</small></th><td>{s.gag106[3]}</td><td>von {gag} {gag === 1 ? 'Versuch' : 'Versuchen'}</td></tr>}
              {s.quasi106 > 0 && <tr><th scope="row">Quasi 106 (über zwei Aufnahmen)</th><td>{s.quasi106}</td><td /></tr>}
              {s.tactical > 0 && <tr><th scope="row">Taktische Null</th><td>{s.tactical}</td><td>{q(s.tactical, s.x01.turns)} der Aufnahmen</td></tr>}
              {s.ditto > 0 && <tr><th scope="row">Zweimal dieselben drei Darts</th><td>{s.ditto}</td><td>{q(s.ditto, s.x01.turns)} der Aufnahmen</td></tr>}
              {Object.entries(s.named).sort(byCount).map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td><td>{q(c, s.fullTurns)} der Aufnahmen</td></tr>)}
            </tbody></table>}</section>
        <section><h2>Spezialwürfe</h2>
          <table class="data"><tbody>{PICKABLE.map((n) => ({ n, c: s.specials[n] ?? 0 })).sort((a, b) => b.c - a.c).map(({ n, c }) => (
            <tr key={n}><th scope="row">{SPECIALS[n]}{n === 'hole' && c > 0 && <small>{Object.entries(s.holes).map(([h, k]) => (k > 1 ? `${h} ${k}x` : h)).join(', ')}</small>}</th><td>{c}</td><td>{q(c, s.darts)} der Darts</td></tr>))}</tbody></table>
          <p class="hint">Alles, was im Spiel über die Taste „Spezial“ eingetragen wurde.</p></section>
        <section><h2>Letzte Matches</h2><MatchList list={[...list].sort((a, b) => b.done! - a.done!).slice(0, 10)} /><button onClick={() => go('matches')}>Alle Matches</button></section>
      </>}
    </Page>
  );
}
