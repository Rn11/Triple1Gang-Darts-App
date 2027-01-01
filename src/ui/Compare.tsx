import { useMemo, useState } from 'preact/hooks';
import { precision } from '../engine/aim';
import { average, computeStats, form, GOOD_FROM, OVER, type Stats } from '../engine/stats';
import { profile, ratedMatches, ratedProfiles, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, Toggle, mm, num, pct } from './bits';
import { LineChart, type Series } from './LineChart';
import { Filters, useFilters } from './Filters';
import { sinceHint } from './Since';

const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];
interface Row {
  label: string;
  /** Vergleichswert, undefined = noch keine Daten */
  v: (s: Stats) => number | undefined;
  show: (s: Stats) => string;
  /** Absolute Zahl zur Quote, nur in der Tabelle */
  total?: (s: Stats) => string;
  low?: boolean;
  /** Ende der Balkenskala, sonst der höchste Wert der Auswahl */
  max?: number;
}
const share = (hit: number, of: number) => (of ? hit / of : undefined);
const rate = (label: string, r: (s: Stats) => { hit: number; of: number }, low = false): Row =>
  ({ label, v: (s) => share(r(s).hit, r(s).of), show: (s) => pct(r(s)), total: (s) => (r(s).of ? `${num(r(s).hit, 0)} von ${num(r(s).of, 0)}` : ''), max: 1, low });
const value = (label: string, v: Row['v'], digits: number, low = false): Row => ({ label, v, show: (s) => num(v(s), digits), low });
const x01 = (s: Stats) => (s.x01.turns ? s : undefined);

const MAIN: Row[] = [
  value('3-Dart-Average', (s) => x01(s) && average(s.x01), 2),
  value('First 9', (s) => x01(s) && average(s.first9), 2),
  rate('Check-out-Quote', (s) => s.checkout),
  rate('Matches gewonnen', (s) => s.matches),
  rate('Legs gewonnen', (s) => s.legs),
  value('Marks pro Runde (Cricket)', (s) => share(s.mpr.marks, s.mpr.rounds), 2),
];
const aim = (s: Stats) => precision(s.aim);
const MORE: Row[] = [
  value('First 3', (s) => x01(s) && average(s.first3), 2),
  ...[0, 1, 2].map((i) => value(`${i + 1}. Dart (Ø Punkte)`, (s) => share(s.nth.points[i], s.nth.darts[i]), 2)),
  rate('Ziel getroffen beim Punkten', (s) => ({ hit: aim(s)?.hit ?? 0, of: aim(s)?.darts ?? 0 })),
  { label: 'Streuung beim Punkten', v: (s) => aim(s)?.spread, show: (s) => mm(aim(s)?.spread), low: true },
  rate('Check beim ersten Versuch', (s) => s.tries.first),
  value('Versuche pro Check', (s) => share(s.tries.darts, Object.values(s.tries.need).reduce((a, b) => a + b, 0)), 2, true),
  value('Bestes Match (Average)', (s) => s.bestMatch?.value, 2),
  value('Höchste Aufnahme', (s) => s.bestTurn?.value, 0),
  value('Höchstes Finish', (s) => s.highestCheckout?.value, 0),
  value('Kürzestes Leg (Darts)', (s) => s.shortestLeg?.value, 0, true),
  ...OVER.map((n): Row => ({ label: n === 180 ? '180' : `${n}+`, v: (s) => share(s.over[n], s.x01.turns), show: (s) => `${s.over[n]} (${pct({ hit: s.over[n], of: s.x01.turns })})` })),
  ...[20, 19].map((n) => rate(`T${n}`, (s) => ({ hit: s.fields[n]?.[2] ?? 0, of: s.darts }))),
  { label: 'Finishes ab 100', v: (s) => share(s.finishes[100], s.checkout.hit), show: (s) => String(s.finishes[100]) },
  { label: `Gute Matches (ab ${GOOD_FROM})`, v: (s) => share(s.good[GOOD_FROM], s.matches.of), show: (s) => String(s.good[GOOD_FROM]) },
  rate('Gelegt', (s) => s.setup),
  rate('Korrigiert', (s) => s.fix),
  rate('Überworfen', (s) => ({ hit: s.busts, of: s.x01.turns }), true),
  { label: 'Triple 0', v: (s) => share(s.blank.scoring + s.blank.finish, s.fullTurns), show: (s) => String(s.blank.scoring + s.blank.finish), low: true },
  rate('Taktische Nullen', (s) => ({ hit: s.tactical, of: s.x01.turns })),
  rate('Ausbullen gewonnen', (s) => ({ hit: s.bull.won, of: s.bull.of })),
  { label: 'Spezielle Aufnahmen', v: (s) => share(Object.values(s.named).reduce((a, b) => a + b, 0), s.fullTurns), show: (s) => String(Object.values(s.named).reduce((a, b) => a + b, 0)) },
];

export function Compare() {
  useDb();
  const matches = ratedMatches();
  const { match, ...filters } = useFilters();
  const [direct, setDirect] = useState(false);
  // Feste Plätze: Wer abgewählt wird, macht nur seinen Platz frei, die anderen behalten ihre Farbe
  const [slots, setSlots] = useState<(string | undefined)[]>(() => {
    const n = (id: string) => matches.filter((m) => m.players.includes(id)).length;
    return ratedProfiles().map((p) => ({ id: p.id, n: n(p.id) })).filter((p) => p.n).sort((a, b) => b.n - a.n).slice(0, 2).map((p) => p.id);
  });
  const series = useMemo(() => COLORS.map((color, i) => ({ color, id: slots[i] })).filter((s): s is Series => !!s.id), [slots]);
  const ids = series.map((s) => s.id);
  const toggle = (id: string) => setSlots((old) => {
    const next = COLORS.map((_, i) => old[i]);
    const have = next.indexOf(id);
    if (have >= 0) next[have] = undefined;
    else if (next.includes(undefined)) next[next.indexOf(undefined)] = id;
    return next;
  });
  const list = useMemo(() => matches.filter((m) => match(m) && (direct ? ids.every((p) => m.players.includes(p)) : ids.some((p) => m.players.includes(p)))), [matches, match, direct, series]);
  const stats = useMemo(() => ids.map((p) => computeStats(list, p, viewOf)), [list]);
  const points = useMemo(() => form(list, ids, 20, viewOf), [list]);
  const shared = list.filter((m) => ids.every((p) => m.players.includes(p)));
  const rows = (all: Row[]) => all.filter((r) => stats.some((s) => r.v(s) !== undefined));
  const best = (r: Row) => {
    const vs = stats.map(r.v).filter((v): v is number => v !== undefined);
    const b = r.low ? Math.min(...vs) : Math.max(...vs);
    return vs.length > 1 && vs.some((v) => v !== b) ? b : undefined;
  };
  return (
    <Page title="Spieler vergleichen">
      <section>
        <p class="hint">Zwei bis vier Spieler antippen.</p>
        <div class="chips who" role="group" aria-label="Spieler">
          {ratedProfiles().map((p) => { const s = series.find((x) => x.id === p.id); return (
            <button key={p.id} class={s ? 'pickd' : ''} aria-pressed={!!s} disabled={!s && ids.length === 4} onClick={() => toggle(p.id)}>
              <Avatar id={p.id} size={28} />{p.name}{s && <i class="dot" style={{ background: s.color }} />}</button>); })}
        </div>
        <Filters {...filters} />
        {sinceHint()}
        <Toggle label="Nur gemeinsame Matches" hint="Zählt nur Matches, in denen alle ausgewählten Spieler dabei waren" value={direct} onChange={setDirect} />
      </section>
      {ids.length < 2 ? <p class="empty">Wähle mindestens zwei Spieler aus.</p> : !list.length ? <p class="empty">Keine beendeten Matches mit dieser Auswahl.</p> : <>
        <section><h2>Direkte Duelle</h2>
          <p>{shared.length ? `${shared.length === 1 ? 'Ein gemeinsames Match' : `${shared.length} gemeinsame Matches`}. Siege: ${ids.map((p) => `${profile(p).name} ${shared.filter((m) => winnerOf(m) === p).length}`).join(', ')}.` : 'Noch kein gemeinsames Match.'}</p>
        </section>
        {points.length > 1 && <section><h2>Average im Verlauf (X01)</h2>
          <div class="legend">{series.map((s) => <span key={s.id}><i class="dot" style={{ background: s.color }} />{profile(s.id).name}</span>)}</div>
          <LineChart points={points} series={series} />
        </section>}
        <section><h2>Im Vergleich</h2><div class="duel">
          {rows(MAIN).map((r) => {
            const max = r.max ?? Math.max(...stats.map((s) => r.v(s) ?? 0), 0.001);
            return <div key={r.label}><h3>{r.label}</h3>{series.map((s, i) => (
              <div key={s.id}><span>{profile(s.id).name}</span><i style={{ width: `${(100 * (r.v(stats[i]) ?? 0)) / max}%`, background: s.color }} /><b>{r.show(stats[i])}</b></div>
            ))}</div>;
          })}
        </div></section>
        <section><h2>Alle Werte</h2><div class="scroll"><table class="data">
          <thead><tr><th />{series.map((s) => <th key={s.id}><i class="dot" style={{ background: s.color }} />{profile(s.id).name}</th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">Matches</th>{stats.map((s, i) => <td key={i}>{s.matches.of}</td>)}</tr>
            {rows([...MAIN, ...MORE]).map((r) => { const b = best(r); return (
              <tr key={r.label}><th scope="row">{r.label}</th>{stats.map((s, i) => <td key={i} class={b !== undefined && r.v(s) === b ? 'best' : ''}>{r.show(s)}{r.total && <small class="below">{r.total(s)}</small>}</td>)}</tr>); })}
          </tbody></table></div>
          <p class="hint">Gelb markiert ist jeweils der beste Wert. Bei Anzahlen zählt der Anteil an den Aufnahmen, damit Vielspieler keinen Vorteil haben.</p></section>
      </>}
    </Page>
  );
}
