import { useMemo } from 'preact/hooks';
import { ChevronRight, Medal, Star, TrendingUp, Trophy } from 'lucide-preact';
import { newRecords } from '../engine/records';
import { GOOD_FROM, computeStats, type Stats } from '../engine/stats';
import type { Match } from '../engine/types';
import { db, profile, viewOf } from '../store';
import { Avatar, amount, byCount, go } from './bits';
import { newAwards } from './Player';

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
    ...named,
  ];
};

/** Rekorde, neue Titel und besondere Würfe eines beendeten Matches */
export function Highlights({ m }: { m: Match }) {
  const { records, fresh, extras } = useMemo(() => {
    const before = db.matches.filter((x) => x.done && x.id !== m.id && x.done < m.done!);
    const now = m.players.map((p) => computeStats([m], p, viewOf));
    const latest = !db.matches.some((x) => (x.done ?? 0) > m.done!);
    return {
      records: newRecords(m.players, now, m.players.map((p) => computeStats(before, p, viewOf)), computeStats(before, undefined, viewOf)),
      // Nur beim neuesten Match, sonst wären alle später verdienten Titel falsch zugeordnet
      fresh: latest ? newAwards(m) : [],
      extras: m.players.map((p, i) => ({ p, list: special(now[i]) })).filter((x) => x.list.length),
    };
  }, [m]);
  return (
    <>
      {records.length > 0 && <section class="records"><h2>Neue Rekorde</h2><ul class="rows">{records.map((r) => (
        <li key={r.p + r.label} class={r.all ? 'top' : ''}>{r.all ? <Trophy size={28} class="gold" /> : <TrendingUp size={28} />}
          <span>{r.label}: {amount(r.kind, r.value)}<small>{r.all ? 'Rekord aller Spieler' : 'Persönlicher Rekord'} von {profile(r.p).name}{r.old !== undefined && `, vorher ${amount(r.kind, r.old)}`}</small></span></li>))}</ul></section>}
      {fresh.length > 0 && <section><h2>Neu freigeschaltet</h2><ul class="rows">{fresh.map((t) => <li key={t.p + t.name}><button onClick={() => go('player-' + t.p)}>
        {t.stage ? <Medal size={32} class={`medal s${t.stage}`} /> : t.hard ? <Star size={32} class="gold" /> : <Avatar id={t.p} />}<span>{t.name}<small>{profile(t.p).name}{t.stage ? ', Meilenstein' : ', Titel'}</small></span><ChevronRight /></button></li>)}</ul></section>}
      {extras.length > 0 && <section><h2>Besonderes</h2><ul class="rows">{extras.map(({ p, list }) => <li key={p}><Avatar id={p} /><span>{profile(p).name}<small>{list.join(', ')}</small></span></li>)}</ul></section>}
    </>
  );
}
