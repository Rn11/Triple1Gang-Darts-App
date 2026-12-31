import { useMemo, useState } from 'preact/hooks';
import { ChartColumn, ChevronRight, Dumbbell, Lock, Medal, Pencil, Star, Trophy } from 'lucide-preact';
import { STAGES, awards, type Awards } from '../engine/awards';
import { average, computeStats, form, inAllModes } from '../engine/stats';
import { FORMAT_NAMES } from '../engine/tournament';
import type { Match } from '../engine/types';
import { counts, db, isRated, profile, ratedMatches, resultsFor, save, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, byCount, day, go, num, pct, stamp } from './bits';
import { MatchList, Tile } from './Stats';
import { LineChart } from './LineChart';
import { ProfileEditor } from './Profiles';
import { sinceHint } from './Since';

// Matches, Turniere und Profile werden bei jeder Änderung als neue Liste gesetzt, darum genügt der Vergleich der Listen
let seen: unknown[] = [];
let cache: Record<string, Awards> = {};
/** Wer nicht zur Statistik zählt, bekommt auch keine Titel, Meilensteine und Trophäen. */
export function awardsOf(id: string): Awards {
  const now = [ratedMatches(), db.tours, db.profiles];
  if (now.some((x, i) => x !== seen[i])) {
    seen = now;
    cache = {};
  }
  return (cache[id] = cache[id] ?? (counts(id) ? awards(id, ratedMatches(), db.tours, resultsFor, viewOf, winnerOf) : awards(id, [], [], resultsFor)));
}
/** Der gewählte Titel, solange er noch verdient ist (eine Korrektur kann ihn wieder nehmen). */
export const titleOf = (id: string) => {
  const chosen = profile(id).title;
  return chosen ? awardsOf(id).titles.find((t) => t.id === chosen && t.done)?.name : undefined;
};

/** Titel und Meilensteine, die erst durch dieses Match dazugekommen sind. */
export function newAwards(m: Match): { p: string; name: string; stage?: number; hard?: boolean }[] {
  if (!isRated(m)) return [];
  const before = ratedMatches().filter((x) => x.id !== m.id);
  return m.players.filter(counts).flatMap((p) => {
    const had = awards(p, before, db.tours, resultsFor, viewOf, winnerOf);
    const now = awardsOf(p);
    return [
      ...now.titles.filter((t, i) => t.done && !had.titles[i].done).map((t) => ({ p, name: t.name, hard: t.hard })),
      ...now.milestones.filter((x, i) => x.stage > had.milestones[i].stage).map((x) => ({ p, name: `${num(x.steps[x.stage - 1], 0)}x ${x.name}`, stage: x.stage })),
    ];
  });
}

/** Die wichtigsten Zahlen auf einen Blick, alles Weitere steht in der Statistik. */
function Overview({ id, matches }: { id: string; matches: Match[] }) {
  const list = useMemo(() => matches.filter((m) => m.players.includes(id)).sort((a, b) => b.done! - a.done!), [matches, id]);
  const rated = useMemo(() => list.filter(inAllModes), [list]);
  const s = useMemo(() => computeStats(rated, id, viewOf), [rated, id]);
  const points = useMemo(() => form(list, [id], 20, viewOf), [list, id]);
  if (!list.length) return <><p class="hint">{db.matches.some((m) => m.done && m.players.includes(id)) ? 'Kein Match, das zur Statistik zählt.' : 'Noch kein beendetes Match.'}</p>{sinceHint()}</>;
  const x = s.x01.turns > 0;
  const known = [
    ...Object.entries(s.named),
    ['Littler', s.littler.hit] as const,
    ['106 über D8, D25, D20', s.gag106[3]] as const,
    ...Object.entries(s.checks),
  ].filter(([, n]) => n > 0).sort(byCount).slice(0, 5);
  return (
    <>
      {sinceHint()}
      {rated.length > 0 && <section><h2>Auf einen Blick</h2><div class="tiles">
        <Tile label="Matches gewonnen" value={pct(s.matches)} sub={`${s.matches.hit} von ${s.matches.of}`} />
        {x && <>
          <Tile label="3-Dart-Average" value={num(average(s.x01), 2)} sub={`bestes Match ${num(s.bestMatch?.value, 2)}`} />
          <Tile label="Check-out-Quote" value={pct(s.checkout)} sub={`${s.checkout.hit} von ${s.checkout.of} Darts`} />
          <Tile label="Höchstes Finish" value={num(s.highestCheckout?.value, 0)} best={s.highestCheckout} />
          <Tile label="180er" value={String(s.over[180])} sub={`${s.over[140]} Aufnahmen ab 140`} />
        </>}
        {s.mpr.rounds > 0 && <Tile label="Marks pro Runde (Cricket)" value={num(s.mpr.marks / s.mpr.rounds, 2)} />}
      </div>{rated.length < list.length && <p class="hint">Ohne DartPG, das steht in der Statistik für sich.</p>}</section>}
      {points.length > 1 && <section><h2>Average im Verlauf (X01)</h2><LineChart points={points} series={[{ id, color: 'var(--s1)' }]} /></section>}
      {known.length > 0 && <section><h2>Häufigste Spezialwürfe</h2><table class="data"><tbody>{known.map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td></tr>)}</tbody></table></section>}
      <section><h2>Letzte Matches</h2><MatchList list={list.slice(0, 5)} /></section>
    </>
  );
}

export function Player({ id }: { id: string }) {
  const { group } = useDb();
  const [edit, setEdit] = useState(false);
  const p = db.profiles.find((x) => x.id === id);
  if (!p || p.gone) return <Page title="Profil"><p class="empty">Dieses Profil gibt es nicht mehr.</p></Page>;
  const a = awardsOf(id);
  const title = titleOf(id);
  const got = a.titles.filter((t) => t.done);
  const wear = (t?: string) => save('profiles', { ...p, title: t });
  return (
    <Page title="Profil" actions={<button class="icon" aria-label="Profil bearbeiten" onClick={() => setEdit(true)}><Pencil /></button>}>
      <div class="champion"><Avatar id={id} size={72} /><p><b>{p.name}</b>{title ?? 'Noch kein Titel gewählt'}</p></div>
      {group && <p class="hint">Dieses Profil gilt für die ganze Online-Gruppe und ist auf allen ihren Geräten zu sehen{group.at ? `. Zuletzt abgeglichen am ${stamp(group.at)}` : ''}.</p>}
      {p.guest ? <p class="hint">{p.name} zählt nicht zur Statistik, also gibt es hier auch keine Titel, Meilensteine und Trophäen. Unter „Profil bearbeiten“ lässt sich das jederzeit ändern, dann zählen auch alle bisherigen Matches.</p> : <Overview id={id} matches={ratedMatches()} />}
      {!p.guest && <button onClick={() => go('stats-' + id)}><ChartColumn size={20} />Ganze Statistik</button>}
      <button onClick={() => go('training-' + id)}><Dumbbell size={20} />Training</button>
      {!p.guest && <><section><h2>Trophäen</h2>
        {!a.trophies.length ? <p class="hint">Noch keine. Für jedes gewonnene Turnier kommt hier ein Pokal dazu.</p>
          : <ul class="rows">{a.trophies.map((t) => <li key={t.id}><button onClick={() => go('tour-' + t.id)}><Trophy class="gold" size={32} /><span>{t.name}<small>{day(t.at)}, {FORMAT_NAMES[t.format]}, {t.players.length} Spieler</small></span><ChevronRight /></button></li>)}</ul>}
      </section>
      <section><h2>Meilensteine</h2>
        <p class="hint">Vier Stufen: {STAGES.map((s, i) => <span key={s} class={`stage s${i + 1}`}><Medal size={18} />{s}</span>)}</p>
        <ul class="miles">{a.milestones.map((x) => { const next = x.steps[x.stage]; const from = x.stage ? x.steps[x.stage - 1] : 0; return (
          <li key={x.id} class={`s${x.stage}`}><Medal size={34} aria-label={x.stage ? STAGES[x.stage - 1] : 'Noch keine Stufe'} />
            <span>{x.name}<small>{next ? `${num(x.have, 0)} von ${num(next, 0)}` : `${num(x.have, 0)}, höchste Stufe`}</small>
              <i class="meter"><i style={{ width: `${next ? (100 * (x.have - from)) / (next - from) : 100}%` }} /></i></span></li>); })}</ul>
      </section>
      <section><h2>Titel</h2>
        <p class="hint">{got.length} von {a.titles.length} freigeschaltet. {got.length ? 'Tippe auf einen Titel, um ihn am Profil zu zeigen.' : 'Freigeschaltete Titel kannst du am Profil zeigen.'}</p>
        {got.length > 0 && <div class="pick" role="radiogroup" aria-label="Titel am Profil">
          {got.map((t) => <button key={t.id} role="radio" aria-checked={p.title === t.id} class={t.hard ? 'hard' : ''} onClick={() => wear(t.id)}>{t.hard && <Star size={22} aria-label="Besonders schwer" />}<span>{t.name}<small>{t.text}</small></span></button>)}
          <button role="radio" aria-checked={!title} onClick={() => wear()}><span>Keinen Titel zeigen</span></button>
        </div>}
        {[false, true].map((hard) => { const list = a.titles.filter((t) => !t.done && t.hard === hard); return list.length > 0 && <>{hard && <h3>Besonders schwer</h3>}<ul class="rows locked">{list.map((t) => (
          <li key={t.id} class={t.hard ? 'hard' : ''}>{t.hard ? <Star size={20} aria-label="Besonders schwer" /> : <Lock size={20} />}<span>{t.name}<small>{t.text}</small></span>{t.goal > 1 && <b>{num(t.have, 0)}/{num(t.goal, 0)}</b>}</li>))}</ul></>; })}
      </section>
      </>}
      {edit && <ProfileEditor id={id} onClose={() => setEdit(false)} />}
    </Page>
  );
}
