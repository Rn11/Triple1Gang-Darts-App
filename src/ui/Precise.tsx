import { AIMS, precision, type AimCount } from '../engine/aim';
import type { Rate, Stats } from '../engine/stats';
import { byCount, mm, num, pct } from './bits';
import { Tile } from './Stats';

const q = (hit: number, of: number) => pct({ hit, of });

/** Punkte im Schnitt je Position in der Aufnahme */
export function NthDart({ all, high }: { all: { points: number; darts: number }[]; high?: { points: number; darts: number }[] }) {
  const avg = (x: { points: number; darts: number }) => num(x.darts ? x.points / x.darts : undefined, 2);
  const most = Math.max(0.1, ...all.map((x) => (x.darts ? x.points / x.darts : 0)));
  return (
    <table class="data bars"><thead><tr><th>Dart</th><th /><th>Ø Punkte</th>{high && <th>ab 171 Rest</th>}</tr></thead><tbody>{all.map((x, i) => (
      <tr key={i}><th scope="row">{i + 1}. Dart</th><td class="bar"><i style={{ width: `${x.darts ? (100 * x.points) / x.darts / most : 0}%` }} /></td><td>{avg(x)}</td>{high && <td>{avg(high[i])}</td>}</tr>))}</tbody></table>
  );
}

/** Genauigkeit und Streuung, mit geschätzten Zielen */
export function Precise({ aim, x01 }: { aim: AimCount; x01?: boolean }) {
  const all = precision(aim);
  const double = precision(aim, ['D']);
  if (!all && !double) return null;
  const rows = [...AIMS.map((k) => ({ name: k === 'D25' ? 'Bullseye' : k, p: precision(aim, [k]) })).sort((a, b) => (b.p?.darts ?? 0) - (a.p?.darts ?? 0)), { name: 'Doubles (Check)', p: double }].filter((r) => r.p);
  return (
    <section><h2>Genauigkeit</h2><div class="tiles">
      {all && <>
        <Tile label="Ziel getroffen" value={q(all.hit, all.darts)} sub={`${num(all.hit, 0)} von ${num(all.darts, 0)} Darts beim Punkten`} />
        <Tile label="Richtige Zahl" value={q(all.number, all.darts)} sub="Single, Double oder Triple" />
        <Tile label="Streuung" value={mm(all.spread)} sub={`Fehlwürfe ${mm(all.miss)} daneben`} />
      </>}
      {double && <Tile label="Doubles beim Checken" value={q(double.hit, double.darts)} sub={`Streuung ${mm(double.spread)}, grob geschätzt`} />}
    </div>
      <div class="scroll"><table class="data"><thead><tr><th>Ziel</th><th>Darts</th><th>Getroffen</th><th>Richtige Zahl</th><th>Streuung</th></tr></thead><tbody>{rows.map(({ name, p }) => (
        <tr key={name}><th scope="row">{name}</th><td>{num(p!.darts, 0)}</td><td>{q(p!.hit, p!.darts)}</td><td>{q(p!.number, p!.darts)}</td><td>{mm(p!.spread)}</td></tr>))}</tbody></table></div>
      <details><summary>So wird gerechnet</summary><p class="hint">Die App kennt nur die getroffenen Felder und schätzt das Ziel aus dem Dart und denen davor und danach: Eine 5 oder 12 galt der T20, eine 7 der T19. {x01 && 'Zum Punkten zählen nur Darts ab 171 Rest. '}Streuung ist der typische Abstand des getroffenen Felds vom Ziel auf einer echten Scheibe. Neben der T20 sind das bei der Single 20 etwa 3 cm, bei der 5 etwa 4 cm und bei der D20 gut 6 cm. Wo genau der Dart im Feld steckt, ist nicht bekannt. Abpraller, Robin Hoods und Trickshots zählen nicht mit.{double && ' Beim Checken bleiben Darts außen vor, die weit vom passenden Double landen, denn dort war wohl etwas anderes gemeint.'}</p></details>
    </section>
  );
}

const NEED = ['1. Versuch', '2. Versuch', '3. Versuch', '4. Versuch', '5. Versuch', '6. oder später'];
/** Wie viele Darts ein Check braucht */
export function Tries({ s }: { s: Stats }) {
  const { tries } = s;
  const checks = Object.values(tries.need).reduce((a, b) => a + b, 0);
  if (!tries.turns.of) return null;
  return (
    <section><h2>Checkversuche</h2><div class="tiles">
      <Tile label="Versuche pro Check" value={num(checks ? tries.darts / checks : undefined, 2)} sub="Darts auf ein Finish, bis das Leg aus ist" />
      <Tile label="Gleich beim ersten Versuch" value={pct(tries.first)} sub={`in ${tries.first.hit} von ${tries.first.of} Legs mit Chance`} />
      <Tile label="Aufnahmen mit Chance" value={num(tries.turns.of, 0)} sub={`${pct(tries.turns)} davon gecheckt`} />
    </div>
      <table class="data bars"><thead><tr><th>In der Aufnahme</th><th /><th>Checks</th><th>Versuche</th><th>Quote</th></tr></thead><tbody>{[0, 1, 2].map((i) => {
        const r: Rate = { hit: tries.hit[i], of: tries.of[i] };
        return <tr key={i}><th scope="row">{i + 1}. Dart</th><td class="bar blue"><i style={{ width: `${r.of ? (100 * r.hit) / r.of : 0}%` }} /></td><td>{r.hit}</td><td>{r.of}</td><td>{pct(r)}</td></tr>; })}</tbody></table>
      {checks > 0 && <table class="data bars"><thead><tr><th>Gecheckt beim</th><th /><th>Legs</th><th>Anteil</th></tr></thead><tbody>{NEED.map((name, i) => { const n = tries.need[i + 1] ?? 0; return (
        <tr key={name}><th scope="row">{name}</th><td class="bar blue"><i style={{ width: `${(100 * n) / checks}%` }} /></td><td>{n}</td><td>{q(n, checks)}</td></tr>); })}</tbody></table>}
      <p class="hint">Ein Versuch ist jeder Dart, mit dem das Leg hätte enden können. Die zweite Tabelle zählt sie über das ganze Leg.</p>
    </section>
  );
}

/** Lieblingsfelder: worauf gepunktet, was gestellt und womit gecheckt wird */
export function Favourites({ s }: { s: Stats }) {
  const left = Object.entries(s.left).sort(byCount);
  const checks = Object.entries(s.checkedOn).sort(byCount);
  const aims = AIMS.map((k) => [k, s.aim.darts[k] ?? 0] as const).sort(byCount);
  const laid = left.reduce((n, [, c]) => n + c, 0);
  const scored = aims.reduce((n, [, c]) => n + c, 0);
  const done = checks.reduce((n, [, c]) => n + c, 0);
  if (!laid && !scored && !done) return null;
  return (
    <section><h2>Lieblingsfelder</h2><div class="tiles">
      {scored > 0 && <Tile label="Beim Punkten" value={aims[0][0]} sub={`${q(aims[0][1], scored)} der Darts, geschätzt`} />}
      {laid > 0 && <Tile label="Stellt sich am liebsten" value={left[0][0]} sub={`${left[0][1]} von ${laid} Mal`} />}
      {done > 0 && <Tile label="Checkt am häufigsten mit" value={checks[0][0]} sub={`${checks[0][1]} von ${done} Checks`} />}
    </div>
      {laid > 0 && <table class="data bars"><thead><tr><th>Gestellt</th><th /><th>Anzahl</th><th>Anteil</th><th>Checks damit</th></tr></thead><tbody>{left.slice(0, 8).map(([k, c]) => (
        <tr key={k}><th scope="row">{k}</th><td class="bar blue"><i style={{ width: `${(100 * c) / left[0][1]}%` }} /></td><td>{c}</td><td>{q(c, laid)}</td><td>{s.checkedOn[k] ?? 0}</td></tr>))}</tbody></table>}
      <p class="hint">Gestellt: Aus einem Rest ohne Finish mit einem Dart wurde einer mit, bei 52 und einer 12 also die D20. Wer vom Double in die Single rutscht, hat sich das neue Feld nicht ausgesucht, das zählt nicht.</p>
    </section>
  );
}
