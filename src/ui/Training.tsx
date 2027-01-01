import { useMemo, useState } from 'preact/hooks';
import { ArrowLeft, ChartColumn, Check, ChevronRight, Trash2, Undo2 } from 'lucide-preact';
import { dartLabel, points, type Dart } from '../engine/board';
import { detectTurn } from '../engine/specials';
import { addDart, fieldsFor, isHit, newTraining, progress, trainingResult, trainingValue, undoDart, type Training, type TrainingKind } from '../engine/training';
import { OUT_NAMES, type OutMode } from '../engine/types';
import { activeProfiles, db, profile, remove, save, set, uid, useDb } from '../store';
import { Board } from './Board';
import { Avatar, Page, Seg, Stepper, Toggle, back, go, num, pct, stamp, swap } from './bits';
import { blankFx, dartFx, play, scoreFx, scoreGlow, specialFx } from './effects';
import { SpecialSheet, useSize } from './Game';
import { LineChart } from './LineChart';
import { Pad } from './Pad';
import { Tile } from './Stats';

const KINDS: Record<TrainingKind, string> = { scoring: 'Scoring', checkout: 'Check-outs' };
const valueText = (t: Training) => (t.kind === 'scoring' ? `Ø ${num(trainingValue(t), 2)}` : `${num(trainingValue(t), 1)} % getroffen`);
const describe = (t: Training) => (t.kind === 'scoring' ? `Scoring, ${t.rounds} Aufnahmen` : `Check-outs, ${OUT_NAMES[t.out]}, ${t.rounds} Aufnahmen`);

/** Neues Training einstellen und frühere ansehen */
export function Trainings({ player }: { player?: string }) {
  const { settings, trainings } = useDb();
  const people = activeProfiles();
  const x = settings.train;
  const [chosen, setChosen] = useState(player);
  const who = [chosen, x.player].find((id) => people.some((p) => p.id === id));
  const put = (p: Partial<typeof x>) => set({ train: { ...x, ...p } });
  const all = fieldsFor(x.out);
  const [some, setSome] = useState(x.fields.length > 0);
  const fields = some ? all.filter((d) => x.fields.includes(dartLabel(d))) : all;
  const mine = useMemo(() => trainings.filter((t) => t.players[0] === who).sort((a, b) => b.at - a.at), [trainings, who]);
  const open = mine.filter((t) => !t.done);
  const past = mine.filter((t) => t.done && t.kind === x.kind);
  const chart = past.slice(0, 20).reverse().map((t) => ({ match: t.id, at: t.at, avg: { [who!]: trainingValue(t) } }));
  const [n, setN] = useState(10);
  const total = x.kind === 'checkout' ? fields.length * x.per : x.rounds;
  const start = () => {
    const t = newTraining({ id: uid(), at: Date.now(), kind: x.kind, player: who!, rounds: x.kind === 'checkout' ? x.per : x.rounds, out: x.out, fields, mix: x.mix });
    put({ player: who });
    save('trainings', t);
    go('drill-' + t.id);
  };
  const problem = !who ? 'Spieler wählen' : x.kind === 'checkout' && !fields.length ? 'Felder wählen' : '';
  return (
    <Page title="Training" foot={<button class="primary" disabled={!!problem} onClick={start}>{problem || `${KINDS[x.kind]} starten`}</button>}>
      <section><h2>Spieler</h2>
        {!people.length && <p class="empty">Leg erst unter „Spielerprofile“ jemanden an.</p>}
        <div class="chips" role="radiogroup" aria-label="Spieler">{people.map((p) => <button key={p.id} role="radio" aria-checked={p.id === who} onClick={() => { setChosen(p.id); put({ player: p.id }); }}><Avatar id={p.id} size={28} />{p.name}</button>)}</div>
      </section>
      {open.length > 0 && <section><h2>Weitermachen</h2><List list={open.slice(0, 3)} /></section>}
      <section><h2>Übung</h2>
        <Seg label="Übung" value={x.kind} options={Object.entries(KINDS) as [TrainingKind, string][]} onChange={(kind) => put({ kind })} />
        {x.kind === 'scoring' ? <>
          <p class="hint">So viele Punkte wie möglich, ohne Restpunktzahl. Am Ende stehen Average, hohe Aufnahmen und Triple-Quote.</p>
          <Stepper label="Aufnahmen" value={x.rounds} step={5} min={5} max={100} onChange={(rounds) => put({ rounds })} />
        </> : <>
          <p class="hint">Jede Aufnahme gilt einem Feld. Nach dem Treffer oder drei Darts kommt das nächste.</p>
          <Seg label="Check-out" value={x.out} options={Object.entries(OUT_NAMES) as [OutMode, string][]} onChange={(out) => put({ out })} />
          <Stepper label="Aufnahmen je Feld" value={x.per} min={1} max={20} onChange={(per) => put({ per })} />
          <Seg label="Felder" value={some ? 'some' : 'all'} options={[['all', `Alle ${all.length} Felder`], ['some', 'Felder auswählen']]} onChange={(v) => { setSome(v === 'some'); if (v === 'all') put({ fields: [] }); }} />
          {some && <div class="holes fieldpick">{all.map((d) => { const l = dartLabel(d); return <button key={l} aria-pressed={x.fields.includes(l)} onClick={() => put({ fields: x.fields.includes(l) ? x.fields.filter((f) => f !== l) : [...x.fields, l] })}>{l}</button>; })}</div>}
          <Toggle label="Reihenfolge mischen" value={x.mix} onChange={(mix) => put({ mix })} />
        </>}
        {total > 0 && <p class="hint">Das sind {total} Aufnahmen, höchstens {total * 3} Darts.</p>}
      </section>
      {past.length > 0 && <section><h2>Verlauf: {KINDS[x.kind]}</h2>
        {chart.length > 1 && <LineChart points={chart} series={[{ id: who!, color: 'var(--s1)' }]} page="drill-" one="Training" label={x.kind === 'scoring' ? 'Average pro Training im Verlauf' : 'Trefferquote pro Training im Verlauf'} />}
        <List list={past.slice(0, n)} />
        {past.length > n && <button onClick={() => setN(n + 20)}>Weitere anzeigen ({past.length - n})</button>}
      </section>}
      {trainings.some((t) => t.done) && <button onClick={() => go(who && mine.some((t) => t.done) ? 'practice-' + who : 'practice')}><ChartColumn size={20} />Trainingsstatistik</button>}
      <p class="hint">Trainings zählen nicht zur Statistik der Matches, zu Titeln oder Rekorden.</p>
    </Page>
  );
}

const List = ({ list }: { list: Training[] }) => (
  <ul class="rows">{list.map((t) => <li key={t.id}><button onClick={() => go('drill-' + t.id)}>
    <span>{t.turns.length ? valueText(t) : 'Noch nicht begonnen'}<small>{describe(t)}{!t.done && `, ${t.turns.length} davon geworfen`}</small><small>{stamp(t.last ?? t.at)}</small></span><ChevronRight /></button></li>)}</ul>
);

function Result({ t }: { t: Training }) {
  const [sure, setSure] = useState(false);
  const r = trainingResult(t);
  const p = t.players[0];
  const before = db.trainings.filter((x) => x.done && x.id !== t.id && x.at < t.at && x.players[0] === p && x.kind === t.kind && (t.kind === 'scoring' || x.out === t.out)).map(trainingValue);
  const best = before.length ? Math.max(...before) : undefined;
  const now = trainingValue(t);
  const show = (n: number) => (t.kind === 'scoring' ? num(n, 2) : `${num(n, 1)} %`);
  const rate = (s: number, m: number) => { const f = r.fields[dartLabel({ s, m: m as 1 })]; return f ? 0.15 + 0.85 * (f.hit / f.of) : 0; };
  const again = () => {
    const id = uid();
    save('trainings', { id, at: Date.now(), players: t.players, kind: t.kind, rounds: t.rounds, targets: t.targets, out: t.out, turns: [] });
    swap('drill-' + id);
  };
  const fields = Object.entries(r.fields);
  return (
    <Page title={KINDS[t.kind]} foot={<><button class="primary" onClick={again}>Nochmal</button><button onClick={() => swap('training-' + p)}>Übersicht</button></>}>
      <div class="champion"><Avatar id={p} size={64} /><p><b>{profile(p).name}</b>{describe(t)}</p></div>
      {best !== undefined && now > best && <p class="gold">Persönliche Bestleistung, vorher {show(best)}.</p>}
      <section><div class="tiles">
        {t.kind === 'scoring' ? <>
          <Tile label="3-Dart-Average" value={num(now, 2)} sub={best !== undefined && now <= best ? `Bestleistung ${show(best)}` : undefined} />
          <Tile label="Punkte" value={num(r.points, 0)} sub={`mit ${r.darts} Darts`} />
          <Tile label="Beste Aufnahme" value={String(r.best)} />
          <Tile label="Triple getroffen" value={pct({ hit: r.triples, of: r.darts })} sub={`${r.triples} von ${r.darts} Darts`} />
          {[60, 100, 140].map((n) => <Tile key={n} label={`Aufnahmen ab ${n}`} value={String(r.over[n])} />)}
          <Tile label="180er" value={String(r.over[180])} />
        </> : <>
          <Tile label="Trefferquote" value={pct(r.check)} sub={`${r.check.hit} von ${r.check.of} Darts`} />
          <Tile label="Felder geschafft" value={`${r.check.hit}`} sub={`von ${t.rounds} Aufnahmen`} />
          <Tile label="Gleich mit dem ersten Dart" value={String(r.first)} />
          {best !== undefined && now <= best && <Tile label="Bestleistung" value={show(best)} />}
        </>}
      </div></section>
      {fields.length > 0 && <section><h2>Je Feld</h2><div class="split">
        <Board heat={rate} label="Trefferquote je Feld" />
        <table class="data"><thead><tr><th>Feld</th><th>Treffer</th><th>Darts</th><th>Quote</th></tr></thead>
          <tbody>{fields.sort((a, b) => b[1].hit / b[1].of - a[1].hit / a[1].of).map(([f, x]) => <tr key={f}><th scope="row">{f}</th><td>{x.hit}</td><td>{x.of}</td><td>{pct(x)}</td></tr>)}</tbody></table>
      </div></section>}
      <details><summary>Alle Aufnahmen</summary><ol class="log">{t.turns.map((d, i) => <li key={i} class="flat"><span>{t.kind === 'checkout' ? dartLabel(t.targets[i]) : `${i + 1}.`}</span><span>{d.map(dartLabel).join('  ')}</span><span class="sum">{t.kind === 'checkout' ? d.some((x) => isHit(x, t.targets[i])) ? <Check size={22} class="gold" aria-label="Getroffen" /> : '–' : r.scores[i]}</span></li>)}</ol></details>
      <div class="actions">
        <button onClick={() => save('trainings', undoDart(t))}><Undo2 size={20} />Letzten Dart zurücknehmen</button>
        <button class="danger" onClick={() => { if (!sure) return setSure(true); remove('trainings', t.id); back(); }}><Trash2 size={20} />{sure ? 'Wirklich löschen?' : 'Training löschen'}</button>
      </div>
    </Page>
  );
}

/** Ein Training: Eingabe oder, wenn alles geworfen ist, das Ergebnis */
export function Drill({ id }: { id: string }) {
  useDb();
  const [special, setSpecial] = useState(false);
  const [ref, [w, h]] = useSize();
  const t = db.trainings.find((x) => x.id === id);
  if (!t) return <Page title="Training"><p class="empty">Dieses Training gibt es nicht mehr.</p></Page>;
  if (t.done) return <Result t={t} />;
  const { turn, darts, target } = progress(t);
  const r = trainingResult(t);
  const p = t.players[0];
  const checkout = t.kind === 'checkout';
  const sum = darts.reduce((n, d) => n + points(d), 0);
  const before = t.turns[turn - 1];
  const store = (x: Training) => save('trainings', { ...x, last: Date.now(), ...(progress(x).over ? { done: Date.now() } : {}) });
  const act = (...list: Dart[]) => {
    const next = list.reduce(addDart, t);
    store(next);
    const thrown = next.turns[turn];
    const last = list[list.length - 1];
    const scored = thrown.reduce((n, d) => n + points(d), 0);
    const named = !checkout && detectTurn({ darts: thrown, before: 501, after: 501 - scored, bust: false, won: false });
    const glow = !checkout && thrown.length === 3 ? scoreGlow(scored) : undefined;
    if (checkout && isHit(last, target!)) play([{ title: 'Getroffen!', look: 'small', ms: 900, sound: specialFx({ kind: 'Ansage', name: '' }).sound }]);
    else if (last.x) play([dartFx(last.x)]);
    else if (named) play([specialFx(named, glow)]);
    else if (glow) play([scoreFx(scored, glow)]);
    else if (thrown.length === 3 && thrown.every((d) => !d.s)) play([blankFx()]);
  };
  const label = checkout ? dartLabel(target!) : num(r.darts ? (r.points / r.darts) * 3 : 0, 1);
  // Die Scheibe nur, wo sie neben der Zahl groß genug wird
  const side = checkout && Math.min(w, h * 0.55) > 170;
  const beside = side && w > h * 1.3;
  const big = Math.min(((beside ? w * 0.5 : w) - 40) / (0.5 * (label.length + (checkout ? 0 : 0.5))), (side && !beside ? h * 0.45 : h) * 0.5, 340);
  const text = Math.max(16, Math.min(w * 0.05, h * 0.07, 34));
  return (
    <div class="game drill">
      <header class="bar">
        <button class="icon" aria-label="Training unterbrechen" onClick={() => back()}><ArrowLeft /></button>
        <h1>{KINDS[t.kind]}<small>Aufnahme {turn + 1} von {t.rounds}</small></h1>
      </header>
      <div class="scores" ref={ref} style={{ fontSize: `${text}px` }}>
        <div class={`score on${beside ? ' beside' : ''}`}>
          <div class="facts">
            <div class="who"><Avatar id={p} /><b>{profile(p).name}</b></div>
            <output class="rest" style={{ fontSize: `${big}px` }}><span>{!checkout && <small>Ø</small>}{label}</span></output>
            <div class="sub">{checkout ? <><b>{r.check.hit}</b>Treffer mit {r.check.of === 1 ? 'einem Dart' : `${r.check.of} Darts`}, {pct(r.check)}</> : <><b>{num(r.points, 0)}</b>Punkte, beste Aufnahme {r.best}</>}</div>
            <div class="sub">{before ? <>Zuvor {checkout ? `${dartLabel(t.targets[turn - 1])}: ` : <b>{r.scores[turn - 1]}</b>}<span class="darts">{before.map(dartLabel).join(' ')}</span></> : 'Noch kein Wurf'}</div>
          </div>
          {side && <Board heat={(s, m) => (s === target!.s && m === target!.m ? 1 : 0)} label={`Ziel ${label}`} />}
        </div>
      </div>
      <div class="input">
        <div class="turn" aria-live="polite">
          {[0, 1, 2].map((i) => <span key={i} class={darts[i] ? `thrown${dartLabel(darts[i]).length > 3 ? ' long' : ''}` : ''}>{darts[i] ? dartLabel(darts[i]) : ''}</span>)}
          {!checkout && <output>{sum}</output>}
        </div>
        {checkout && <button class="primary hitkey" onClick={() => act({ s: target!.s, m: target!.m })}><Check />{label} getroffen</button>}
        <div class="padbox"><Pad layout={db.settings.pad} under={db.settings.under} perRow={db.settings.perRow} onDart={act} onSpecial={() => setSpecial(true)}
          onUndo={() => { if (t.turns.length) store(undoDart(t)); }} blanks={3 - darts.length} onBlank={() => act(...Array.from({ length: 3 - darts.length }, () => ({ s: 0, m: 1 as const })))} mark={checkout ? [target!.s] : undefined} /></div>
      </div>
      {special && <SpecialSheet onClose={() => setSpecial(false)} onPick={(d) => { setSpecial(false); act(d); }} />}
    </div>
  );
}
