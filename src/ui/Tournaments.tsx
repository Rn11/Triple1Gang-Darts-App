import { useState } from 'preact/hooks';
import { CalendarDays, Plus, Trash2, Trophy } from 'lucide-preact';
import { BYE, FORMAT_NAMES, buildTournament, type Format, type Game, type Tournament } from '../engine/tournament';
import { fixtureOf } from '../engine/plan';
import { DEFAULT_CONFIG, type Config } from '../engine/types';
import { activeProfiles, db, profile, removeTour, resultsFor, save, uid, useDb } from '../store';
import { Avatar, Page, Seg, Sheet, Stepper, Toggle, back, day, go, stamp, swap } from './bits';
import { Bulls, ConfigEditor, HeroPicker, PlayerPicker, heroOf, startMatch } from './Setup';

export function Tournaments() {
  const { tours } = useDb();
  return (
    <Page title="Turniere" foot={<button class="primary" onClick={() => go('newtour')}><Plus size={20} />Neues Turnier</button>}>
      {!tours.length && <p class="empty">Noch kein Turnier. Möglich sind Liga, K.-o. mit und ohne Losers-Bracket und Schweizer System.</p>}
      <ul class="rows">{[...tours].reverse().map((t) => { const v = buildTournament(t, resultsFor(t)); return (
        <li key={t.id}><button onClick={() => go('tour-' + t.id)}>{v.champion && <Avatar id={v.champion} />}<span>{t.name}<small>{day(t.at)}, {FORMAT_NAMES[t.format]}, {t.players.length} Spieler{v.champion ? `. Sieger: ${profile(v.champion).name}` : ', läuft'}</small></span></button></li>); })}
      </ul>
    </Page>
  );
}

export function NewTournament() {
  useDb();
  const [t, setT] = useState<Tournament>(() => ({
    id: uid(), at: Date.now(), name: '', format: 'ko', players: db.settings.setup.players.filter((p) => activeProfiles().some((x) => x.id === p)),
    cfg: { ...DEFAULT_CONFIG, ...db.settings.setup.cfg, handicaps: {} }, double: false, losers: false, rounds: 3, playoffs: 0, walkovers: {},
  }));
  const [hero, setHero] = useState<string>();
  const [shuffle, setShuffle] = useState(true);
  const put = (x: Partial<Tournament>) => setT((o) => ({ ...o, ...x }));
  const cfg = (c: Config) => put({ cfg: c });
  const n = t.players.length;
  const create = () => {
    const players = [...t.players];
    if (shuffle) for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [players[i], players[j]] = [players[j], players[i]]; }
    const heroes = t.cfg.mode === 'dartpg' ? Object.fromEntries(players.map((p) => [p, heroOf(t.cfg, p)])) : {};
    save('tours', { ...t, at: Date.now(), name: t.name.trim() || `Turnier vom ${day(Date.now())}`, players, cfg: { ...t.cfg, heroes }, playoffs: t.format === 'ko' || t.playoffs > n ? 0 : t.playoffs });
    swap('tour-' + t.id);
  };
  const po: [number, string][] = [[0, 'Keine'], [2, 'Finale'], [4, 'Top 4'], [8, 'Top 8']];
  return (
    <Page title="Neues Turnier" foot={<button class="primary" disabled={n < 3} onClick={create}>{n < 3 ? 'Mindestens 3 Spieler wählen' : 'Turnier starten'}</button>}>
      <section><label class="field"><span>Name</span><input value={t.name} maxLength={40} placeholder={`Turnier vom ${day(Date.now())}`} onInput={(e) => put({ name: e.currentTarget.value })} /></label></section>
      <PlayerPicker players={t.players} onChange={(players) => put({ players })} />
      <section>
        <Toggle label="Setzliste auslosen" hint="Sonst gilt die Reihenfolge oben" value={shuffle} onChange={setShuffle} />
        <h2>Turniersystem</h2>
        <Seg label="Turniersystem" value={t.format} options={Object.entries(FORMAT_NAMES) as [Format, string][]} onChange={(format) => put({ format })} />
        {t.format === 'ko' && <Toggle label="Losers-Bracket" hint="Raus ist erst, wer zweimal verliert" value={t.losers} onChange={(losers) => put({ losers })} />}
        {t.format === 'league' && <Toggle label="Hin- und Rückrunde" value={t.double} onChange={(double) => put({ double })} />}
        {t.format === 'swiss' && <Stepper label="Runden" value={t.rounds} min={1} max={Math.max(1, Math.min(9, n - 1))} onChange={(rounds) => put({ rounds })} />}
        {t.format !== 'ko' && <div class="labelled"><span>Playoffs</span><Seg label="Playoffs" value={t.playoffs} options={po.filter(([k]) => k <= Math.max(n, 2))} onChange={(playoffs) => put({ playoffs })} /></div>}
      </section>
      {t.cfg.mode === 'dartpg' && n > 0 && <section><h2>Klassen</h2><div class="pick">{t.players.map((p) => <button key={p} onClick={() => setHero(p)}><Avatar id={p} /><span>{profile(p).name}</span></button>)}</div></section>}
      <ConfigEditor cfg={t.cfg} players={t.players} onChange={cfg} />
      {hero && <Sheet title={profile(hero).name} onClose={() => setHero(undefined)}>
        <HeroPicker hero={heroOf(t.cfg, hero)} free={db.settings.freeSkills} onChange={(h) => cfg({ ...t.cfg, heroes: { ...t.cfg.heroes, [hero]: h } })} />
        <button class="primary" onClick={() => setHero(undefined)}>Fertig</button></Sheet>}
    </Page>
  );
}

export const playable = (g: Game) => !!g.a && !!g.b && g.a !== BYE && g.b !== BYE;

const STAGES: [string, (g: Game) => boolean][] = [
  ['Runden', (g) => g.stage === 'round'], ['Winners-Bracket', (g) => g.stage === 'winners'],
  ['Losers-Bracket', (g) => g.stage === 'losers'], ['Finale', (g) => g.stage === 'final'],
];

export function TournamentPage({ id }: { id: string }) {
  const { tours, matches, plans } = useDb();
  const [open, setOpen] = useState<Game>();
  const [bull, setBull] = useState(false);
  const [sure, setSure] = useState(false);
  const t = tours.find((x) => x.id === id);
  if (!t) return <Page title="Turnier"><p class="empty">Dieses Turnier gibt es nicht mehr.</p></Page>;
  const look = resultsFor(t);
  const v = buildTournament(t, look);
  const asked = v.games.filter((g) => playable(g) && !g.winner && fixtureOf(plans, t.id, g.id, g.a!, g.b!)?.ok === false).length;
  const name = (s: string | null) => (s === null ? 'offen' : s === BYE ? 'Freilos' : profile(s).name);
  const matchOf = (g: Game) => matches.find((m) => m.tour?.id === t.id && m.tour.game === g.id && m.players.includes(g.a!) && m.players.includes(g.b!));
  const start = (order: string[], bulls?: string[][]) => go('game-' + startMatch(t.cfg, order, { id: t.id, game: open!.id }, bulls));
  const tap = (g: Game) => {
    const m = matchOf(g);
    if (m) go('game-' + m.id);
    else setOpen(g);
  };
  const Card = (g: Game) => {
    const legs = g.a && g.b ? look(g.id, g.a, g.b)?.legs : undefined;
    const ready = playable(g);
    const date = ready && !g.winner && fixtureOf(plans, t.id, g.id, g.a!, g.b!);
    return (
      <button key={g.id} class={`pair${ready && !g.winner ? ' ready' : ''}`} disabled={!ready} onClick={() => tap(g)}>
        {[g.a, g.b].map((s, i) => <span key={i} class={!s || s === BYE ? 'none' : g.winner ? (g.winner === s ? 'win' : 'lose') : ''}>{name(s)}<b>{s && legs ? legs[s] ?? '' : g.winner && g.winner === s && ready ? 'k. S.' : ''}</b></span>)}
        {date && date.ok && <small>{stamp(date.at)}</small>}
      </button>
    );
  };
  return (
    <Page title={t.name}>
      {v.champion && <div class="champion"><Avatar id={v.champion} size={72} /><p><b>{profile(v.champion).name}</b> gewinnt das Turnier</p><button onClick={() => go('player-' + v.champion)}><Trophy size={20} />Trophäen</button></div>}
      {!v.champion && <button onClick={() => go('plan-' + t.id)}><CalendarDays size={20} />{asked ? `Terminplaner (${asked === 1 ? '1 offener Vorschlag' : `${asked} offene Vorschläge`})` : 'Terminplaner'}</button>}
      {v.table && <section><h2>Tabelle</h2><table class="data"><thead><tr><th>Spieler</th><th>Spiele</th><th>Siege</th><th>Legs</th></tr></thead><tbody>
        {v.table.map((r, i) => <tr key={r.p} class={t.playoffs && i === t.playoffs - 1 ? 'cut' : ''}><th scope="row">{i + 1}. {profile(r.p).name}</th><td>{r.played}</td><td>{r.won}</td><td>{r.diff > 0 ? '+' : ''}{r.diff}</td></tr>)}
      </tbody></table></section>}
      {STAGES.map(([title, is]) => {
        const games = v.games.filter(is);
        if (!games.length) return null;
        const rounds = [...new Set(games.map((g) => g.round))];
        return <section key={title}><h2>{title === 'Winners-Bracket' && !t.losers ? (t.format === 'ko' ? 'Turnierbaum' : 'Playoffs') : title}</h2>
          <div class={`bracket${title === 'Runden' ? ' wrap' : ''}`}>{rounds.map((r) => { const gs = games.filter((g) => g.round === r); return <div key={r}><h3>{gs[0].title}</h3><div>{gs.map(Card)}</div></div>; })}</div></section>;
      })}
      <button class="quiet danger" onClick={() => { if (!sure) return setSure(true); removeTour(t.id); back(); }}><Trash2 size={20} />{sure ? 'Wirklich löschen? Die Trophäe geht verloren, die Matches bleiben in der Statistik.' : 'Turnier löschen'}</button>
      {open && !bull && <Sheet title={`${name(open.a)} gegen ${name(open.b)}`} onClose={() => setOpen(undefined)}>
        {open.winner && <p>Kampflos für {name(open.winner)} gewertet.</p>}
        {[open.a!, open.b!].map((p, i) => <button key={p} class={i ? '' : 'primary'} onClick={() => start(i ? [open.b!, open.a!] : [open.a!, open.b!])}>{profile(p).name} beginnt</button>)}
        <button onClick={() => setBull(true)}>Ausbullen</button>
        <h3>Kampflos werten</h3>
        <div class="actions">{[open.a!, open.b!].map((p) => <button key={p} onClick={() => { save('tours', { ...t, walkovers: { ...t.walkovers, [open.id]: p } }); setOpen(undefined); }}>Sieg für {profile(p).name}</button>)}
          {open.winner && <button onClick={() => { const { [open.id]: _x, ...w } = t.walkovers; save('tours', { ...t, walkovers: w }); setOpen(undefined); }}>Wertung aufheben</button>}</div>
      </Sheet>}
      {open && bull && <Bulls title="Ausbullen" order={[open.a!, open.b!]} groups={[[open.a!, open.b!]]} onClose={() => setBull(false)} onDone={start} />}
    </Page>
  );
}
