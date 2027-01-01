import { useMemo, useState } from 'preact/hooks';
import { ChartColumn, ChevronRight, Crown, Dumbbell, Flame, Heart, Lock, Medal, Pencil, Star, Trophy } from 'lucide-preact';
import { STAGES, awards, type Awards, type Title, type TitleKind } from '../engine/awards';
import { CROWNS, crownTitles, crowns } from '../engine/crowns';
import { average, computeStats, form, inAllModes } from '../engine/stats';
import { FORMAT_NAMES } from '../engine/tournament';
import type { Match } from '../engine/types';
import { counts, db, isRated, profile, ratedMatches, ratedProfiles, resultsFor, save, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, amount, byCount, day, go, num, pct, stamp } from './bits';
import { MatchList, Tile } from './Stats';
import { LineChart } from './LineChart';
import { ProfileEditor } from './Profiles';
import { sinceHint } from './Since';

// Matches, Turniere und Profile werden bei jeder Änderung als neue Liste gesetzt, darum genügt der Vergleich der Listen
let seen: unknown[] = [];
let cache: Record<string, Awards> = {};
let held: ReturnType<typeof crowns> | undefined;
/** Wer nicht zur Statistik zählt, bekommt auch keine Titel, Meilensteine und Trophäen. */
export function awardsOf(id: string): Awards {
  const now = [ratedMatches(), db.tours, db.profiles];
  if (now.some((x, i) => x !== seen[i])) {
    seen = now;
    cache = {};
    held = undefined;
  }
  return (cache[id] = cache[id] ?? (counts(id) ? awards(id, ratedMatches(), db.tours, resultsFor, viewOf, winnerOf) : awards(id, [], [], resultsFor)));
}
const careersOf = (of: (id: string) => Awards) => Object.fromEntries(ratedProfiles().map((p) => [p.id, of(p.id).career]));
/** Titel, die nur einer haben kann. Dafür müssen alle Profile ausgewertet sein, darum erst auf Nachfrage. */
function crownsNow() {
  awardsOf(''); // verwirft Veraltetes
  return (held = held ?? crowns(careersOf(awardsOf)));
}
export const crownsOf = (id: string): Title[] => crownTitles(crownsNow(), id, amount);
/** Alle freigeschalteten Titel, die sich am Profil zeigen lassen */
export const wonTitles = (id: string) => [...crownsOf(id), ...awardsOf(id).titles].filter((t) => t.done);
/** Der gewählte Titel, solange er noch verdient ist (eine Korrektur oder ein Besserer kann ihn wieder nehmen). */
export const titleOf = (id: string): Title | undefined => {
  const chosen = profile(id).title;
  if (!chosen) return;
  return (chosen in CROWNS ? crownsOf(id) : awardsOf(id).titles).find((t) => t.id === chosen && t.done);
};
export const TitleName = ({ t }: { t: Title }) => <span class={`title ${t.kind ?? ''}`}>{t.name}</span>;
const TITLE_ICON: Record<TitleKind, [typeof Star, string]> = { medium: [Flame, 'Mittelschwer'], hard: [Star, 'Besonders schwer'], special: [Heart, 'Der Gang gewidmet'], crown: [Crown, 'Kann nur einer haben'] };
export function TitleIcon({ kind, size }: { kind: TitleKind; size: number }) {
  const [I, label] = TITLE_ICON[kind];
  return <I size={size} class={`t-${kind}`} aria-label={label} />;
}

/** Titel und Meilensteine, die erst durch dieses Match dazugekommen sind. */
export function newAwards(m: Match): { p: string; name: string; stage?: number; kind?: TitleKind; from?: string[] }[] {
  if (!isRated(m)) return [];
  const before = ratedMatches().filter((x) => x.id !== m.id);
  const past = Object.fromEntries(m.players.filter(counts).map((p) => [p, awards(p, before, db.tours, resultsFor, viewOf, winnerOf)]));
  // Wer nicht mitgespielt hat, steht noch genauso da wie vor dem Match
  const old = crowns(careersOf((p) => past[p] ?? awardsOf(p)));
  return m.players.filter(counts).flatMap((p) => {
    const had = past[p];
    const now = awardsOf(p);
    return [
      ...crownsOf(p).filter((t) => t.done && !old[t.id].holders.includes(p)).map((t) => ({ p, name: t.name, kind: t.kind, from: old[t.id].holders.filter((o) => !t.holders!.includes(o)) })),
      ...now.titles.filter((t, i) => t.done && !had.titles[i].done).map((t) => ({ p, name: t.name, kind: t.kind })),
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
  const [laid] = Object.entries(s.left).sort(byCount);
  const known = [
    ...Object.entries(s.named),
    ['Taktische Null', s.tactical] as const,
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
        <Tile label="Geworfene Punkte" value={num(s.thrown, 0)} sub={x ? `${num(s.bustPoints, 0)} überworfen` : undefined} />
        {laid && <Tile label="Lieblingsfeld zum Checken" value={laid[0]} sub={`${laid[1]}-mal gestellt, ${s.checkedOn[laid[0]] ?? 0} Checks`} />}
        {s.mpr.rounds > 0 && <Tile label="Marks pro Runde (Cricket)" value={num(s.mpr.marks / s.mpr.rounds, 2)} />}
      </div>{rated.length < list.length && <p class="hint">Ohne DartPG, das steht in der Statistik für sich.</p>}</section>}
      {points.length > 1 && <section><h2>Average im Verlauf (X01)</h2><LineChart points={points} series={[{ id, color: 'var(--s1)' }]} /></section>}
      {known.length > 0 && <section><h2>Häufigste Spezialwürfe</h2><table class="data"><tbody>{known.map(([n, c]) => <tr key={n}><th scope="row">{n}</th><td>{c}</td></tr>)}</tbody></table></section>}
      <section><h2>Letzte Matches</h2><MatchList list={list.slice(0, 5)} /></section>
    </>
  );
}

/** Titel, die noch fehlen */
function Locked({ title, hint, list }: { title?: string; hint?: string; list: Title[] }) {
  const open = list.filter((t) => !t.done);
  if (!open.length) return null;
  return (
    <>{title && <h3>{title}</h3>}{hint && <p class="hint">{hint}</p>}<ul class="rows locked">{open.map((t) => (
      <li key={t.id} class={t.kind}>{t.kind ? <TitleIcon kind={t.kind} size={20} /> : <Lock size={20} />}<span>{t.name}<small>{t.text}</small></span>{t.goal > 1 && <b>{num(t.have, 0)}/{num(t.goal, 0)}</b>}</li>))}</ul></>
  );
}

export function Player({ id }: { id: string }) {
  const { group } = useDb();
  const [edit, setEdit] = useState(false);
  const p = db.profiles.find((x) => x.id === id);
  if (!p || p.gone) return <Page title="Profil"><p class="empty">Dieses Profil gibt es nicht mehr.</p></Page>;
  const a = awardsOf(id);
  const title = titleOf(id);
  const kings = crownsOf(id);
  const got = wonTitles(id);
  const wear = (t?: string) => save('profiles', { ...p, title: t });
  return (
    <Page title="Profil" actions={<button class="icon" aria-label="Profil bearbeiten" onClick={() => setEdit(true)}><Pencil /></button>}>
      <div class="champion"><Avatar id={id} size={72} /><p><b>{p.name}</b>{title ? <TitleName t={title} /> : 'Noch kein Titel gewählt'}</p></div>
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
        <p class="hint">{got.length} von {a.titles.length + kings.length} freigeschaltet. {got.length ? 'Tippe auf einen Titel, um ihn am Profil zu zeigen.' : 'Freigeschaltete Titel kannst du am Profil zeigen.'}</p>
        {got.length > 0 && <div class="pick" role="radiogroup" aria-label="Titel am Profil">
          {got.map((t) => <button key={t.id} role="radio" aria-checked={p.title === t.id} class={t.kind} onClick={() => wear(t.id)}>{t.kind && <TitleIcon kind={t.kind} size={22} />}<span>{t.name}<small>{t.text}{t.best && `: ${t.best}`}</small></span></button>)}
          <button role="radio" aria-checked={!title} onClick={() => wear()}><span>Keinen Titel zeigen</span></button>
        </div>}
        <Locked list={a.titles.filter((t) => !t.kind)} />
        <Locked title="Mittelschwer" list={a.titles.filter((t) => t.kind === 'medium')} />
        <h3>Nur einer kann sie haben</h3>
        <p class="hint">Diese Titel gehören dem Besten aller Profile und wechseln, sobald jemand besser ist. Bei Gleichstand teilt man sie sich.</p>
        <ul class="rows locked">{kings.filter((t) => !t.done).map((t) => (
          <li key={t.id} class="crown"><TitleIcon kind="crown" size={20} /><span>{t.name}<small>{t.text}</small><small>{t.best ? `Zurzeit ${t.holders!.map((o) => profile(o).name).join(', ')} mit ${t.best}` : 'Noch frei'}</small></span></li>))}</ul>
        <Locked title="Der Gang gewidmet" hint="Jeder kann sie bekommen, auch wer nicht so heißt." list={a.titles.filter((t) => t.kind === 'special')} />
        <Locked title="Besonders schwer" list={a.titles.filter((t) => t.kind === 'hard')} />
      </section>
      </>}
      {edit && <ProfileEditor id={id} onClose={() => setEdit(false)} />}
    </Page>
  );
}
