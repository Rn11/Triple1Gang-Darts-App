import { useMemo, useState } from 'preact/hooks';
import { orderByScore, sameRest } from '../engine/match';
import type { Match } from '../engine/types';
import { computeStats } from '../engine/stats';
import { activeProfiles, db, endOf, profile, shownMatches, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, day, go, stamp } from './bits';
import { Checks } from './Checks';
import { UNIT, describe } from './Game';
import { openMatches } from './Saved';

const STEP = 30;
const names = (ids: string[]) => ids.map((p) => profile(p).name).join(', ');
const foes = (ids: string[]) => [names(ids.slice(0, -1)), names(ids.slice(-1))].filter(Boolean).join(' & ');
const darts = (n: number) => `in ${n} ${n === 1 ? 'Dart' : 'Darts'}`;
/** Wer beim nächsten Spiel zuerst wirft, wenn der Schlechteste anfängt */
const nextOf = (m: Match) => {
  const { order, score } = endOf(m);
  const leg = { score, winner: winnerOf(m) };
  const next = orderByScore(m.cfg, order, leg);
  return { next, ties: sameRest(m.cfg, next, leg) };
};
const dartsOf = (m: Match, p: string) => computeStats([m], p, viewOf).darts;

/** Verlauf aller beendeten Matches, das neueste zuerst */
export function Matches() {
  useDb();
  const matches = shownMatches();
  const [who, setWho] = useState('');
  const [n, setN] = useState(STEP);
  const all = useMemo(() => matches.filter((m) => m.done).sort((a, b) => b.done! - a.done!), [matches]);
  const list = who ? all.filter((m) => m.players.includes(who)) : all;
  const open = openMatches(matches).length;
  const latest = all[0];
  const { next, ties } = latest ? nextOf(latest) : { next: [], ties: [] };
  const restOf = (p: string) => {
    const unit = UNIT[latest.cfg.mode];
    return unit && <small>{p === winnerOf(latest) ? 'Sieger' : `${unit} ${endOf(latest).score[p]}`}</small>;
  };
  return (
    <Page title="Matches">
      {open > 0 && <button onClick={() => go('saved')}>{open === 1 ? 'Ein offenes Spiel' : `${open} offene Spiele`} ansehen</button>}
      <Checks />
      {!latest ? <p class="empty">Noch kein beendetes Match. Hier steht später, wer wann gegen wen gespielt hat und in welcher Reihenfolge.</p> : <>
        {latest.players.length > 1 && <section><h2>Nächstes Spiel</h2>
          <ol class="nextup">{next.map((p) => <li key={p}><Avatar id={p} size={32} /><span>{profile(p).name}{restOf(p)}</span></li>)}</ol>
          <p class="hint">Reihenfolge nach dem letzten Match vom {stamp(latest.done!)}: Der schlechteste Stand beginnt, der Sieger wirft zuletzt.{ties.map((g) => ` Gleicher Rest, vorher ausbullen: ${names(g)}.`)}</p>
        </section>}
        <section><h2>Verlauf</h2>
          <label class="field"><span>Spieler</span><select value={who} onChange={(e) => { setWho(e.currentTarget.value); setN(STEP); }}><option value="">Alle</option>{activeProfiles().map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {!list.length && <p class="hint">{profile(who).name} hat noch kein Match beendet.</p>}
          <ul class="rows">{list.slice(0, n).map((m, i) => {
            const { order, score } = endOf(m);
            const won = winnerOf(m) ?? '';
            const unit = UNIT[m.cfg.mode];
            const date = day(m.done!);
            return [
              (i === 0 || day(list[i - 1].done!) !== date) && <li key={date} class="date"><h3>{date}</h3></li>,
              <li key={m.id}><button onClick={() => go('game-' + m.id)}><Avatar id={won} /><span>{profile(won).name} gewinnt{order.length > 1 && ` gegen ${foes(order.filter((p) => p !== won))}`} {darts(dartsOf(m, won))}
                <small>{stamp(m.done!).split(', ')[1]}, {describe(m)}{m.tour && `, Turnier ${db.tours.find((t) => t.id === m.tour!.id)?.name ?? ''}`}</small>
                {m.wait && <small class="waits">Wartet auf Prüfung, zählt noch nicht zur Statistik</small>}
                {order.length > 1 && <small>Wurfreihenfolge zuletzt: {names(order)}</small>}
                <small>Geworfene Darts: {order.map((p) => `${profile(p).name} ${dartsOf(m, p)}`).join(', ')}</small>
                {order.length > 1 && unit && <small>{unit}: {order.map((p) => `${profile(p).name} ${score[p]}`).join(', ')}</small>}</span></button></li>,
            ];
          })}</ul>
          {list.length > n && <button onClick={() => setN(n + STEP)}>Weitere anzeigen ({list.length - n})</button>}
        </section></>}
    </Page>
  );
}
