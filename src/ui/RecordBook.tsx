import { useMemo, useState } from 'preact/hooks';
import { awards, type Career } from '../engine/awards';
import { RECORDS, needed, ranking, singleRecords, type RecordDef } from '../engine/records';
import { inAllModes } from '../engine/stats';
import { profile, ratedMatches, ratedProfiles, resultsFor, useDb, viewOf, winnerOf } from '../store';
import { Avatar, Page, amount, go, num } from './bits';
import { sinceHint } from './Since';

/** So viele Symbole stehen bei einem geteilten Rekord nebeneinander, der Rest als Zahl */
const FACES = 4;
type Ranked = ReturnType<typeof ranking>;

function Entry({ def, rank, careers }: { def: RecordDef; rank: Ranked; careers: Record<string, Career> }) {
  const [first] = rank;
  const tied = rank.filter((r) => r.value === first.value);
  const others = rank.slice(tied.length, tied.length + 2);
  const shared = tied.length > 1;
  const min = def.min && `ab ${num(needed(def.min, careers), 0)} ${def.min.unit}`;
  const hint = [def.hint, min].filter(Boolean).join(', ');
  const open = (r: Ranked[number]) => go(r.match ? 'game-' + r.match : 'player-' + r.p);
  const text = <span><small>{def.label}{hint && ` (${hint})`}</small>{!shared && profile(first.p).name}
    {shared && <span class="sharers">{tied.map((r) => <button key={r.p} onClick={() => open(r)}>{profile(r.p).name}</button>)}</span>}
    {others.length > 0 && <small>Dahinter: {others.map((r) => `${profile(r.p).name} ${amount(def.kind, r.value)}`).join(', ')}</small>}</span>;
  const faces = <span class={`faces${shared ? ' several' : ''}`}>{tied.slice(0, tied.length > FACES ? FACES - 1 : FACES).map((r) => <Avatar key={r.p} id={r.p} size={shared ? 32 : 44} />)}{tied.length > FACES && <i>+{tied.length - FACES + 1}</i>}</span>;
  const body = <>{faces}{text}<b>{amount(def.kind, first.value)}</b></>;
  // Geteilt führt jeder Name zu seinem eigenen Match oder Profil
  return <li>{shared ? <div class="row">{body}</div> : <button class="row" onClick={() => open(first)}>{body}</button>}</li>;
}

/** Rekordbuch: je Eintrag die besten drei aller Profile, ohne DartPG */
export function RecordBook() {
  const { profiles, tours } = useDb();
  const matches = ratedMatches();
  const [more, setMore] = useState(false);
  const { groups, single, careers } = useMemo(() => {
    const list = matches.filter(inAllModes);
    const careers = Object.fromEntries(ratedProfiles().map((p) => [p.id, awards(p.id, list, tours, resultsFor, viewOf, winnerOf).career]));
    const rows = (defs: RecordDef[]) => defs.map((def) => ({ def, rank: ranking(def, careers) })).filter((x) => x.rank.length);
    return { careers, single: rows(singleRecords(careers)), groups: RECORDS.map(([title, defs]) => ({ title, list: rows(defs) })).filter((g) => g.list.length) };
  }, [matches, profiles, tours]);
  const entries = (list: typeof single) => <ul class="fame">{list.map(({ def, rank }) => <Entry key={def.label} def={def} rank={rank} careers={careers} />)}</ul>;
  return (
    <Page title="Rekordbuch">
      {sinceHint()}
      {!groups.length && <p class="empty">Noch keine Rekorde. Sobald das erste Match beendet ist, stehen hier die Besten.</p>}
      {groups.map(({ title, list }) => <section key={title}><h2>{title}</h2>{entries(list)}</section>)}
      {single.length > 0 && <section><h2>Jede Spezialaufnahme einzeln</h2>
        {more && entries(single)}
        <button aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Wieder einklappen' : `Alle ${single.length} anzeigen`}</button></section>}
      {groups.length > 0 && <p class="hint">Antippen öffnet das Match, in dem der Rekord fiel, oder das Profil. Für Quoten und Durchschnitte braucht es mindestens ein Viertel dessen, was ein Spieler im Schnitt hat. Die Grenze steigt also mit der Anzahl der Matches und der Spieler pro Match. DartPG zählt hier nicht mit, nur Turniersiege.</p>}
    </Page>
  );
}
