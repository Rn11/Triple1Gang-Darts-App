import { useMemo } from 'preact/hooks';
import { awards } from '../engine/awards';
import { RECORDS, ranking } from '../engine/records';
import { inAllModes } from '../engine/stats';
import { profile, ratedMatches, ratedProfiles, resultsFor, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, amount, go } from './bits';
import { sinceHint } from './Since';

/** Rekordbuch: je Eintrag die besten drei aller Profile, ohne DartPG */
export function RecordBook() {
  const { profiles, tours } = useDb();
  const matches = ratedMatches();
  const groups = useMemo(() => {
    const list = matches.filter(inAllModes);
    const careers = Object.fromEntries(ratedProfiles().map((p) => [p.id, awards(p.id, list, tours, resultsFor, viewOf, winnerOf).career]));
    return RECORDS.map(([title, defs]) => ({ title, list: defs.map((def) => ({ def, rank: ranking(def, careers) })).filter((x) => x.rank.length) })).filter((g) => g.list.length);
  }, [matches, profiles, tours]);
  return (
    <Page title="Rekordbuch">
      {sinceHint()}
      {!groups.length && <p class="empty">Noch keine Rekorde. Sobald das erste Match beendet ist, stehen hier die Besten.</p>}
      {groups.map(({ title, list }) => (
        <section key={title}><h2>{title}</h2><ul class="fame">{list.map(({ def, rank }) => {
          const [first] = rank;
          const tied = rank.filter((r) => r.value === first.value);
          const others = rank.slice(tied.length, tied.length + 2);
          const body = <><Avatar id={first.p} size={44} /><span><small>{def.label}{def.hint && ` (${def.hint})`}</small>{tied.map((r) => profile(r.p).name).join(', ')}
            {others.length > 0 && <small>Dahinter: {others.map((r) => `${profile(r.p).name} ${amount(def.kind, r.value)}`).join(', ')}</small>}</span><b>{amount(def.kind, first.value)}</b></>;
          return <li key={def.label}><button onClick={() => go(first.match ? 'game-' + first.match : 'player-' + first.p)}>{body}</button></li>;
        })}</ul></section>))}
      {groups.length > 0 && <p class="hint">Antippen öffnet das Match, in dem der Rekord fiel, oder das Profil. DartPG zählt hier nicht mit, nur Turniersiege.</p>}
    </Page>
  );
}
