import type { ComponentChildren } from 'preact';
import { useEffect, useMemo } from 'preact/hooks';
import { ChevronRight, Medal, PartyPopper, TrendingUp, Trophy } from 'lucide-preact';
import { dartLabel } from '../engine/board';
import type { MatchView } from '../engine/match';
import { landmarks, newRecords, type Landmark } from '../engine/records';
import { GOOD_FROM, computeStats, type Stats } from '../engine/stats';
import type { Match } from '../engine/types';
import { counts, db, isRated, profile, ratedMatches, viewOf } from '../store';
import { Avatar, amount, byCount, go, num } from './bits';
import { partyHorn } from './effects';
import { TitleIcon, newAwards } from './Player';

const times = (name: string, n: number) => (n > 1 ? `${n}x ${name}` : name);
/** Was ein Spieler in diesem Match Besonderes geworfen hat */
const special = (s: Stats): string[] => {
  const named = Object.entries(s.named).sort(byCount).map(([n, c]) => times(n.replace(/!$/, ''), c));
  const checks = Object.entries(s.checks).map(([n, c]) => times(n, c));
  return [
    ...(s.good[GOOD_FROM] ? ['Gutes Match'] : []),
    ...(s.finishes[100] ? [times('Finish ab 100', s.finishes[100])] : []),
    ...(s.gag106[3] ? ['106 über D8, D25, D20'] : []),
    ...(s.quasi106 ? ['Quasi 106'] : []),
    ...checks,
    ...(s.littler.hit ? [times('Littler', s.littler.hit)] : []),
    ...(s.tactical ? [times('Taktische Null', s.tactical)] : []),
    ...named,
  ];
};

const BEST: Record<string, string> = { 'Average im Match': 'Bester', 'Average im Leg': 'Bester', Finish: 'Höchstes', Aufnahme: 'Höchste' };
/** Wer den runden Dart geworfen hat und wohin */
function thrower(v: MatchView, { dart, p }: Landmark) {
  let left = dart ?? 0;
  if (!left) return;
  for (const leg of v.legs) for (const t of leg.turns) {
    if (p && t.p !== p) continue;
    if (left <= t.darts.length) return { p: t.p, dart: dartLabel(t.darts[left - 1]) };
    left -= t.darts.length;
  }
  return;
}
function Big({ mark, v }: { mark: Landmark; v: MatchView }) {
  const by = thrower(v, mark);
  return (
    <li><PartyPopper size={40} /><span><b>{num(mark.n, 0)}{mark.unit === '180er' ? '' : '.'} {mark.unit}</b>
      {mark.p ? `von ${profile(mark.p).name}` : 'von allen zusammen'}{by && (mark.p ? `, eine ${by.dart}` : `, geworfen von ${profile(by.p).name}: ${by.dart}`)}</span></li>
  );
}

/** Rekorde, neue Titel und besondere Würfe eines beendeten Matches. Das Größte steht noch über der Tabelle (`children`). */
export function Highlights({ m, v, children }: { m: Match; v: MatchView; children: ComponentChildren }) {
  const { marks, tops, records, fresh, extras } = useMemo(() => {
    // Rekorde und runde Zahlen nur für das, was zur Statistik zählt. „Besonderes“ gehört zu diesem Match und zeigt alle.
    const players = isRated(m) ? m.players.filter(counts) : [];
    const before = ratedMatches().filter((x) => x.id !== m.id && x.done! < m.done!);
    const now = players.map((p) => computeStats([m], p, viewOf));
    const latest = !db.matches.some((x) => (x.done ?? 0) > m.done!);
    const had = players.map((p) => computeStats(before, p, viewOf));
    const everyone = computeStats(before, counts, viewOf);
    const all = newRecords(players, now, had, everyone);
    return {
      marks: landmarks(players, now, had, everyone),
      tops: all.filter((r) => r.all),
      records: all.filter((r) => !r.all),
      // Nur beim neuesten Match, sonst wären alle später verdienten Titel falsch zugeordnet
      fresh: latest ? newAwards(m) : [],
      extras: m.players.map((p) => ({ p, list: special(computeStats([m], p, viewOf)) })).filter((x) => x.list.length),
    };
  }, [m]);
  useEffect(() => {
    // Nur direkt nach dem Match, nicht beim späteren Ansehen
    if (Date.now() - m.done! < 5000 && (marks.length || fresh.some((x) => x.stage))) void partyHorn();
  }, []);
  return (
    <>
      {marks.length + tops.length > 0 && <ul class="landmarks">
        {marks.map((x) => <Big key={x.unit + x.p} mark={x} v={v} />)}
        {tops.map((r) => <li key={r.p + r.label}><Trophy size={40} /><span><b>{BEST[r.label] ?? 'Schnellstes'} {r.label}: {amount(r.kind, r.value)}</b>Rekord aller Spieler von {profile(r.p).name}{r.old !== undefined && `, vorher selbst ${amount(r.kind, r.old)}`}</span></li>)}
      </ul>}
      {children}
      {records.length > 0 && <section><h2>Persönliche Rekorde</h2><ul class="rows">{records.map((r) => (
        <li key={r.p + r.label}><TrendingUp size={28} />
          <span>{r.label}: {amount(r.kind, r.value)}<small>{profile(r.p).name}{r.old !== undefined && `, vorher ${amount(r.kind, r.old)}`}</small></span></li>))}</ul></section>}
      {fresh.length > 0 && <section><h2>Neu freigeschaltet</h2><ul class="rows">{fresh.map((t) => <li key={t.p + t.name}><button onClick={() => go('player-' + t.p)}>
        {t.stage ? <Medal size={32} class={`medal s${t.stage}`} /> : t.kind ? <TitleIcon kind={t.kind} size={32} /> : <Avatar id={t.p} />}<span>{t.name}<small>{profile(t.p).name}{t.stage ? ', Meilenstein' : t.from?.length ? `, Titel übernommen von ${t.from.map((o) => profile(o).name).join(', ')}` : ', Titel'}</small></span><ChevronRight /></button></li>)}</ul></section>}
      {extras.length > 0 && <section><h2>Besonderes</h2><ul class="rows">{extras.map(({ p, list }) => <li key={p}><Avatar id={p} /><span>{profile(p).name}<small>{list.join(', ')}</small></span></li>)}</ul></section>}
    </>
  );
}
