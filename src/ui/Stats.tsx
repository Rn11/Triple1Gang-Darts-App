import { useMemo, useState } from 'preact/hooks';
import { SPECIALS, type Special } from '../engine/board';
import { average, computeStats, matchesFilter, OVER, type Best, type Filter } from '../engine/stats';
import { MODE_NAMES, OUT_NAMES, type Mode, type OutMode } from '../engine/types';
import { profile, useDb, viewOf } from '../store';
import { Avatar, Page, day, go, num, pct } from './bits';
import { Board } from './Board';
import { describe } from './Game';

const parseDay = (s: string, plus = 0) => {
  if (!s) return;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d + plus).getTime();
};

function Tile({ label, value, sub, best }: { label: string; value: string; sub?: string; best?: Best }) {
  const body = <><small>{label}</small><b>{value}</b>{sub && <i>{sub}</i>}</>;
  return best ? <button class="tile" onClick={() => go('game-' + best.match)}>{body}</button> : <div class="tile">{body}</div>;
}

export function Statistics({ player }: { player?: string }) {
  const { matches, profiles } = useDb();
  const [f, setF] = useState<Filter>({});
  const [span, setSpan] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = useMemo(() => span === 'own' ? { from: parseDay(from), to: parseDay(to, 1) }
    : span === 'all' ? {} : { from: Date.now() - Number(span) * 864e5 }, [span, from, to]);
  const list = useMemo(() => matches.filter((m) => m.done && matchesFilter(m, { ...f, ...range }) && (!player || m.players.includes(player))), [matches, f, range, player]);
  const s = useMemo(() => computeStats(list, player, viewOf), [list, player]);
  const most = Math.max(1, ...Object.values(s.fields).flat());
  const x = s.x01.turns > 0;
  const q = (n: number, of: number) => pct({ hit: n, of });
  const totals = Object.entries(s.fields).map(([n, c]) => ({ n: Number(n), c, sum: c[0] + c[1] + c[2] })).sort((a, b) => b.sum - a.sum);
  return (
    <Page title="Statistiken">
      <div class="chips who" role="radiogroup" aria-label="Spieler">
        <button role="radio" aria-checked={!player} onClick={() => location.replace('#stats')}>Gesamt</button>
        {profiles.filter((p) => !p.gone || p.id === player).map((p) => <button key={p.id} role="radio" aria-checked={p.id === player} onClick={() => location.replace('#stats-' + p.id)}><Avatar id={p.id} size={28} />{p.name}</button>)}
      </div>
      <div class="filters">
        <label>Modus<select value={f.mode ?? ''} onChange={(e) => setF({ ...f, mode: (e.currentTarget.value || undefined) as Mode, out: undefined })}><option value="">Alle</option>{Object.entries(MODE_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        {f.mode === 'x01' && <label>Check-out<select value={f.out ?? ''} onChange={(e) => setF({ ...f, out: (e.currentTarget.value || undefined) as OutMode })}><option value="">Alle</option>{Object.entries(OUT_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
        <label>Art<select value={f.tour ?? ''} onChange={(e) => setF({ ...f, tour: (e.currentTarget.value || undefined) as Filter['tour'] })}><option value="">Alle Spiele</option><option value="only">Nur Turniere</option><option value="none">Ohne Turniere</option></select></label>
        <label>Zeitraum<select value={span} onChange={(e) => setSpan(e.currentTarget.value)}><option value="all">Insgesamt</option><option value="7">7 Tage</option><option value="30">30 Tage</option><option value="365">1 Jahr</option><option value="own">Eigener</option></select></label>
        {span === 'own' && <><label>Von<input type="date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} /></label><label>Bis<input type="date" value={to} onChange={(e) => setTo(e.currentTarget.value)} /></label></>}
      </div>
      {!list.length ? <p class="empty">{matches.some((m) => m.done) ? 'Keine Matches mit diesen Filtern.' : 'Sobald ein Match beendet ist, erscheinen hier die Zahlen dazu.'}</p> : <>
        <section><h2>Bilanz</h2><div class="tiles">
          {player ? <>
            <Tile label="Matches gewonnen" value={pct(s.matches)} sub={`${s.matches.hit} Siege, ${s.matches.of - s.matches.hit} Niederlagen`} />
            <Tile label="Sätze gewonnen" value={pct(s.sets)} sub={`${s.sets.hit} von ${s.sets.of}`} />
            <Tile label="Legs gewonnen" value={pct(s.legs)} sub={`${s.legs.hit} von ${s.legs.of}`} />
          </> : <><Tile label="Matches" value={String(list.length)} /><Tile label="Sätze" value={String(s.sets.hit)} /><Tile label="Legs" value={String(s.legs.hit)} /></>}
          <Tile label="Darts geworfen" value={s.darts.toLocaleString('de-DE')} sub={`${q(s.misses, s.darts)} ohne Punkte`} />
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
          <section><h2>Hohe Aufnahmen</h2><table class="data bars"><tbody>
            {OVER.map((n) => <tr key={n}><th scope="row">{n === 180 ? '180' : `${n}+`}</th><td class="bar"><i style={{ width: `${(100 * s.over[n]) / s.x01.turns}%` }} /></td><td>{s.over[n]}</td><td>{q(s.over[n], s.x01.turns)}</td></tr>)}
          </tbody></table></section>
          <section><h2>Check-out</h2><div class="tiles">
            <Tile label="Check-out-Quote" value={pct(s.checkout)} sub={`${s.checkout.hit} von ${s.checkout.of} Darts`} />
            <Tile label="Höchstes Finish" value={num(s.highestCheckout?.value, 0)} best={s.highestCheckout} />
            <Tile label="Kürzestes Leg" value={s.shortestLeg ? `${s.shortestLeg.value} Darts` : '–'} best={s.shortestLeg} />
            <Tile label="Gelegt" value={pct(s.setup)} sub={`${s.setup.hit} von ${s.setup.of}`} />
            <Tile label="Korrigiert" value={pct(s.fix)} sub={`${s.fix.hit} von ${s.fix.of}`} />
            <Tile label="Überworfen" value={q(s.busts, s.x01.turns)} sub={`${s.busts} Aufnahmen`} />
          </div><p class="hint">Gelegt: Aufnahme ab höchstens 170 Rest, nach der ein Finish mit einem Dart steht. Korrigiert: Finish verfehlt, aber in derselben Aufnahme wieder eines gestellt oder gecheckt.</p></section>
        </>}
        {s.mpr.rounds > 0 && <section><h2>Cricket</h2><div class="tiles"><Tile label="Marks pro Runde" value={num(s.mpr.marks / s.mpr.rounds, 2)} /></div></section>}
        <section><h2>Felder</h2><div class="split">
          <Board heat={(n, m) => Math.sqrt((s.fields[n]?.[m - 1] ?? 0) / most)} label="Trefferkarte: je heller, desto mehr Treffer" />
          <table class="data"><thead><tr><th>Main Scoring</th><th>Treffer</th><th>Triple</th><th>Ø Punkte</th></tr></thead><tbody>
            {[20, 19, 18].map((n) => { const c = s.fields[n] ?? [0, 0, 0]; const sum = c[0] + c[1] + c[2];
              return <tr key={n}><th scope="row">{n}</th><td>{sum}</td><td>{q(c[2], sum)}</td><td>{num(sum ? (n * (c[0] + 2 * c[1] + 3 * c[2])) / sum : undefined)}</td></tr>; })}
          </tbody></table></div>
          <details><summary>Alle Felder</summary><table class="data"><thead><tr><th>Feld</th><th>Single</th><th>Double</th><th>Triple</th><th>Anteil</th><th>Ø</th></tr></thead><tbody>
            {totals.map(({ n, c, sum }) => <tr key={n}><th scope="row">{n === 25 ? 'Bull' : n}</th><td>{c[0]}</td><td>{c[1]}</td><td>{n === 25 ? '' : c[2]}</td><td>{q(sum, s.darts)}</td><td>{num((n * (c[0] + 2 * c[1] + 3 * c[2])) / sum)}</td></tr>)}
          </tbody></table></details></section>
        <section><h2>Spezielle Würfe</h2>
          {!Object.keys(s.named).length && !Object.keys(s.specials).length ? <p class="hint">Noch keine Chips, Tonnen oder Abpraller.</p>
            : <table class="data"><tbody>
              {Object.entries(s.named).sort((a, b) => b[1] - a[1]).map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td><td>{q(c, s.fullTurns)} der Aufnahmen</td></tr>)}
              {(Object.entries(s.specials) as [Special, number][]).sort((a, b) => b[1] - a[1]).map(([n, c]) => <tr key={n}><th scope="row">{SPECIALS[n]}{n === 'hole' && ` (${Object.entries(s.holes).map(([h, k]) => (k > 1 ? `${h} ${k}x` : h)).join(', ')})`}</th><td>{c}</td><td>{q(c, s.darts)} der Darts</td></tr>)}
            </tbody></table>}</section>
        <section><h2>Matches</h2><ul class="rows">
          {[...list].sort((a, b) => b.done! - a.done!).slice(0, 50).map((m) => { const v = viewOf(m); return (
            <li key={m.id}><button onClick={() => go('game-' + m.id)}><Avatar id={v.winner ?? ''} /><span>{profile(v.winner ?? '').name} gewinnt{m.players.length > 1 && ` gegen ${m.players.filter((p) => p !== v.winner).map((p) => profile(p).name).join(', ')}`}<small>{day(m.done!)}, {describe(m)}</small></span></button></li>); })}
        </ul>{list.length > 50 && <p class="hint">Die 50 neuesten von {list.length} Matches.</p>}</section>
      </>}
    </Page>
  );
}
