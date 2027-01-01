import { useState } from 'preact/hooks';
import { CalendarDays, Pencil, Plus, Shuffle, Trash2, Trophy } from 'lucide-preact';
import { BYE, FORMAT_NAMES, buildTournament, type Format, type Game, type Tournament } from '../engine/tournament';
import { busy, movable, redraw, replacePlayer, reshape, swapPlayers } from '../engine/draw';
import { fixtureOf } from '../engine/plan';
import { DEFAULT_CONFIG, type Config } from '../engine/types';
import { activeProfiles, db, isAdmin, profile, removeTour, resultsFor, save, saveTour, sortedProfiles, spots, uid, useDb } from '../store';
import { Avatar, Page, Seg, Sheet, Stepper, Toggle, back, day, go, stamp, swap } from './bits';
import { NewProfile } from './Profiles';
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

/** Plätze für Leute, die noch kein Profil haben oder noch nicht feststehen */
function Spots({ t, onAdd, onClose }: { t: Tournament; onAdd: (names: string[]) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const n = t.players.length;
  const add = () => { onAdd([name.trim()]); setName(''); };
  const fill = [4, 8, 16, 32].filter((k) => k > n).slice(0, 3);
  return (
    <Sheet title="Platz freihalten" onClose={onClose}>
      <p class="hint">Für alle, die noch kein Profil haben oder noch nicht in eurer Online-Gruppe sind. Das Turnier kann trotzdem starten, das Profil setzt du später auf der Turnierseite ein.</p>
      <div class="join plain">
        <label>Name, falls schon bekannt<input value={name} maxLength={24} autocomplete="off" placeholder={`Platz ${n + 1}`} onInput={(e) => setName(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) add(); }} /></label>
        <button onClick={add}>Hinzufügen</button>
      </div>
      {fill.length > 0 && <div class="labelled"><span>Oder mit freien Plätzen auffüllen auf</span><div class="seg">{fill.map((k) => <button key={k} onClick={() => { onAdd(Array<string>(k - n).fill('')); onClose(); }}>{k} Spieler</button>)}</div></div>}
      <p role="status">{n === 1 ? 'Ein Teilnehmer' : `${n} Teilnehmer`}, davon {Object.keys(t.open ?? {}).length} freigehalten.</p>
      <button class="primary" onClick={onClose}>Fertig</button>
    </Sheet>
  );
}

const running = (t: Tournament) => (g: Game) => db.matches.some((m) => (!m.done || m.wait) && m.tour?.id === t.id && m.tour.game === g.id && m.players.includes(g.a!) && m.players.includes(g.b!));

export const NewTournament = () => <TournamentForm />;
export function EditTournament({ id }: { id: string }) {
  const old = useDb().tours.find((x) => x.id === id);
  return old ? <TournamentForm old={old} /> : <Page title="Turnier"><p class="empty">Dieses Turnier gibt es nicht mehr.</p></Page>;
}

function TournamentForm({ old }: { old?: Tournament }) {
  useDb();
  const [t, setT] = useState<Tournament>(() => old ?? ({
    id: uid(), at: Date.now(), name: '', format: 'ko', players: db.settings.setup.players.filter((p) => activeProfiles().some((x) => x.id === p)),
    cfg: { ...DEFAULT_CONFIG, ...db.settings.setup.cfg, handicaps: {} }, double: false, losers: false, rounds: 3, playoffs: 0, walkovers: {},
  }));
  const [hero, setHero] = useState<string>();
  const [shuffle, setShuffle] = useState(true);
  const [hold, setHold] = useState(false);
  const [ask, setAsk] = useState<ReturnType<typeof reshape>>();
  const put = (x: Partial<Tournament>) => setT((o) => ({ ...o, ...x }));
  const cfg = (c: Config) => put({ cfg: c });
  const n = t.players.length;
  const setPlayers = (players: string[]) => put({ players, open: Object.fromEntries(Object.entries(t.open ?? {}).filter(([p]) => players.includes(p))) });
  const addSpots = (names: string[]) => {
    const open = { ...t.open };
    const players = [...t.players];
    for (const name of names) {
      const id = uid();
      open[id] = name || `Platz ${players.length + 1}`;
      spots.set(id, open[id]);
      players.push(id);
    }
    put({ players, open });
  };
  const withHeroes = (players: string[]) => ({ ...t.cfg, heroes: t.cfg.mode === 'dartpg' ? Object.fromEntries(players.map((p) => [p, heroOf(t.cfg, p)])) : {} });
  const playoffs = t.format === 'ko' || t.playoffs > n ? 0 : t.playoffs;
  const finish = (r: ReturnType<typeof reshape>) => { saveTour(r.tour, r.moves); back(); };
  const change = () => {
    const { format, players, double, losers, rounds, open } = t;
    // Auf dem neuesten Stand aufbauen, inzwischen könnte ein anderes Gerät etwas gewertet haben
    const r = reshape(old!, { ...old!, name: t.name.trim() || old!.name, format, players, double, losers, rounds, open, playoffs, cfg: withHeroes(players) }, resultsFor(old!), running(old!));
    if (r.lost) setAsk(r);
    else finish(r);
  };
  const create = () => {
    const players = [...t.players];
    if (shuffle) for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [players[i], players[j]] = [players[j], players[i]]; }
    save('tours', { ...t, at: Date.now(), name: t.name.trim() || `Turnier vom ${day(Date.now())}`, players, cfg: withHeroes(players), playoffs });
    swap('tour-' + t.id);
  };
  const po: [number, string][] = [[0, 'Keine'], [2, 'Finale'], [4, 'Top 4'], [8, 'Top 8']];
  return (
    <Page title={old ? 'Turnier bearbeiten' : 'Neues Turnier'} foot={<button class="primary" disabled={n < 3} onClick={old ? change : create}>{n < 3 ? 'Mindestens 3 Spieler wählen' : old ? 'Änderungen speichern' : 'Turnier starten'}</button>}>
      <section><label class="field"><span>Name</span><input value={t.name} maxLength={40} placeholder={`Turnier vom ${day(Date.now())}`} onInput={(e) => put({ name: e.currentTarget.value })} /></label></section>
      {old && <p class="hint">Gespielte Ergebnisse bleiben gültig, solange ihre Paarung noch vorkommt. Passt eins nicht mehr, fragt die App vor dem Speichern nach. Um nur jemanden auszutauschen oder einen freien Platz zu besetzen, tippe auf der Turnierseite auf den Teilnehmer.</p>}
      <PlayerPicker players={t.players} onChange={setPlayers} note={(p) => (t.open?.[p] ? 'Platz freigehalten' : undefined)}><button onClick={() => setHold(true)}><Plus size={20} />Platz freihalten</button></PlayerPicker>
      <section>
        {!old && <Toggle label="Setzliste auslosen" hint="Sonst gilt die Reihenfolge oben" value={shuffle} onChange={setShuffle} />}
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
      {hold && <Spots t={t} onAdd={addSpots} onClose={() => setHold(false)} />}
      {ask && <Sheet title="Ergebnisse passen nicht mehr" onClose={() => setAsk(undefined)}>
        <p>Durch diese Änderung {ask.lost === 1 ? 'zählt ein gespieltes Ergebnis' : `zählen ${ask.lost} gespielte Ergebnisse`} im Turnier nicht mehr, weil es die {ask.lost === 1 ? 'Paarung' : 'Paarungen'} so nicht mehr gibt. Die Matches selbst bleiben im Verlauf und in der Statistik.</p>
        <button class="danger" onClick={() => finish(ask)}>Trotzdem ändern</button>
        <button class="quiet" onClick={() => setAsk(undefined)}>Abbrechen</button>
      </Sheet>}
    </Page>
  );
}

export const playable = (g: Game) => !!g.a && !!g.b && g.a !== BYE && g.b !== BYE;
/** Kann gespielt werden: Beide stehen fest und haben ein Profil. */
export const ready = (t: Tournament, g: Game) => playable(g) && !t.open?.[g.a!] && !t.open?.[g.b!];

/** Einen freien Platz besetzen, jemanden ersetzen oder seinen Platz wieder freigeben */
function PlaceSheet({ t, id, played, onClose }: { t: Tournament; id: string; played: boolean; onClose: () => void }) {
  const spot = t.open?.[id];
  const [name, setName] = useState(spot ?? '');
  const [adding, setAdding] = useState(false);
  const take = (p: string) => { saveTour(replacePlayer(t, id, p)); onClose(); };
  const free = () => {
    const to = uid();
    const next = replacePlayer(t, id, to);
    saveTour({ ...next, open: { ...next.open, [to]: `Platz ${t.players.indexOf(id) + 1}` } });
    onClose();
  };
  if (adding) return <NewProfile onClose={(p) => { setAdding(false); if (p) take(p); }} />;
  if (!spot && played) return (
    <Sheet title={profile(id).name} onClose={onClose}>
      <p>{profile(id).name} hat in diesem Turnier schon gespielt und lässt sich darum nicht mehr austauschen. Offene Spiele kannst du kampflos werten.</p>
      <button onClick={() => go('player-' + id)}>Profil ansehen</button>
    </Sheet>
  );
  const others = sortedProfiles().filter((p) => !t.players.includes(p.id));
  return (
    <Sheet title={spot ? `${spot}: Wer übernimmt den Platz?` : `${profile(id).name} ersetzen`} onClose={onClose}>
      <div class="pick">{others.map((p) => <button key={p.id} onClick={() => take(p.id)}><Avatar id={p.id} /><span>{p.name}</span></button>)}
        <button onClick={() => setAdding(true)}><Plus size={20} /><span>Neuer Spieler</span></button></div>
      {!others.length && <p class="hint">Alle vorhandenen Profile spielen schon mit.</p>}
      {spot ? <div class="join plain">
        <label>Name des Platzes<input value={name} maxLength={24} autocomplete="off" onInput={(e) => setName(e.currentTarget.value)} /></label>
        <button disabled={!name.trim() || name.trim() === spot} onClick={() => { saveTour({ ...t, open: { ...t.open, [id]: name.trim() } }); onClose(); }}>Umbenennen</button>
      </div> : <button onClick={free}>Platz vorerst freihalten</button>}
    </Sheet>
  );
}

/** Paarungen von Hand tauschen oder neu auslosen */
function DrawSheet({ t, onClose }: { t: Tournament; onClose: () => void }) {
  const [sel, setSel] = useState<string>();
  const [sure, setSure] = useState(false);
  const look = resultsFor(t);
  const v = buildTournament(t, look);
  const { games, players } = movable(t, v, running(t));
  const league = t.format === 'league';
  const tap = (p: string) => {
    setSure(false);
    if (!sel || sel === p) return setSel(sel ? undefined : p);
    saveTour(swapPlayers(t, v, sel, p));
    setSel(undefined);
  };
  const draw = () => {
    if (!sure) return setSure(true);
    const next = redraw(t, v, running(t));
    if (league) { const r = reshape(t, next, look, running(t)); saveTour(r.tour, r.moves); } else saveTour(next);
    setSure(false);
  };
  const one = (p: string | null) => (!p || p === BYE ? <span class="none">{p ? 'Freilos' : 'offen'}</span>
    : <button key={p} disabled={!players.includes(p)} aria-pressed={p === sel} onClick={() => tap(p)}><Avatar id={p} size={28} /><span>{profile(p).name}</span></button>);
  return (
    <Sheet title={league ? 'Spielplan neu auslosen' : 'Paarungen ändern'} onClose={onClose}>
      <p class="hint">{league ? 'In der Liga spielt jeder gegen jeden. Neu auslosen ändert nur, in welcher Runde wer gegen wen spielt. Gespielte Ergebnisse bleiben erhalten.'
        : `Tippe zwei Spieler nacheinander an, um sie zu tauschen. ${t.format === 'ko' ? 'Wer schon gespielt hat, behält seinen Platz. Spätere Runden ergeben sich aus den Siegern.' : 'Das geht für alle offenen Spiele der laufenden Runde.'}`}</p>
      {!league && <div class="swaps">{games.map((g) => <div key={g.id}>{one(g.a)}<b>gegen</b>{one(g.b)}</div>)}</div>}
      <button onClick={draw}><Shuffle size={20} />{sure ? 'Wirklich? Die bisherige Auslosung geht verloren.' : 'Neu auslosen'}</button>
      <button class="primary" onClick={onClose}>Fertig</button>
    </Sheet>
  );
}

const STAGES: [string, (g: Game) => boolean][] = [
  ['Runden', (g) => g.stage === 'round'], ['Winners-Bracket', (g) => g.stage === 'winners'],
  ['Losers-Bracket', (g) => g.stage === 'losers'], ['Finale', (g) => g.stage === 'final'],
];

export function TournamentPage({ id }: { id: string }) {
  const { tours, matches, plans } = useDb();
  const [open, setOpen] = useState<Game>();
  const [bull, setBull] = useState(false);
  const [place, setPlace] = useState<string>();
  const [drawing, setDrawing] = useState(false);
  const [sure, setSure] = useState(false);
  const t = tours.find((x) => x.id === id);
  if (!t) return <Page title="Turnier"><p class="empty">Dieses Turnier gibt es nicht mehr.</p></Page>;
  const look = resultsFor(t);
  const v = buildTournament(t, look);
  const asked = v.games.filter((g) => ready(t, g) && !g.winner && fixtureOf(plans, t.id, g.id, g.a!, g.b!)?.ok === false).length;
  const name = (s: string | null) => (s === null ? 'offen' : s === BYE ? 'Freilos' : profile(s).name);
  const took = busy(v, running(t));
  const free = t.players.filter((p) => t.open?.[p]);
  const canDraw = movable(t, v, running(t)).players.length > 0;
  const spotsIn = open ? [open.a!, open.b!].filter((p) => t.open?.[p]) : [];
  const unchecked = (g: Game) => !g.winner && matches.some((m) => m.done && m.wait && m.tour?.id === t.id && m.tour.game === g.id && m.players.includes(g.a!) && m.players.includes(g.b!));
  const matchOf = (g: Game) => matches.find((m) => (!m.wait || m.wait === db.device.id || isAdmin()) && m.tour?.id === t.id && m.tour.game === g.id && m.players.includes(g.a!) && m.players.includes(g.b!));
  const start = (order: string[], bulls?: string[][]) => go('game-' + startMatch(t.cfg, order, { id: t.id, game: open!.id }, bulls));
  const tap = (g: Game) => {
    const m = matchOf(g);
    if (m) go('game-' + m.id);
    else setOpen(g);
  };
  const Card = (g: Game) => {
    const legs = g.a && g.b ? look(g.id, g.a, g.b)?.legs : undefined;
    const known = playable(g);
    const can = ready(t, g);
    const date = can && !g.winner && fixtureOf(plans, t.id, g.id, g.a!, g.b!);
    return (
      <button key={g.id} class={`pair${can && !g.winner ? ' ready' : ''}`} disabled={!known} onClick={() => tap(g)}>
        {[g.a, g.b].map((s, i) => <span key={i} class={!s || s === BYE ? 'none' : g.winner ? (g.winner === s ? 'win' : 'lose') : ''}>{name(s)}<b>{s && legs ? legs[s] ?? '' : g.winner && g.winner === s && known ? 'k. S.' : ''}</b></span>)}
        {known && unchecked(g) && <small>Wartet auf Prüfung</small>}
        {date && date.ok && <small>{stamp(date.at)}</small>}
      </button>
    );
  };
  return (
    <Page title={t.name}>
      {v.champion && <div class="champion"><Avatar id={v.champion} size={72} /><p><b>{profile(v.champion).name}</b> gewinnt das Turnier</p><button onClick={() => go('player-' + v.champion)}><Trophy size={20} />Trophäen</button></div>}
      {!v.champion && <button onClick={() => go('plan-' + t.id)}><CalendarDays size={20} />{asked ? `Terminplaner (${asked === 1 ? '1 offener Vorschlag' : `${asked} offene Vorschläge`})` : 'Terminplaner'}</button>}
      <div class="tourtools">
        <button onClick={() => go('edittour-' + t.id)}><Pencil size={20} />Turnier bearbeiten</button>
        {canDraw && <button onClick={() => setDrawing(true)}><Shuffle size={20} />{t.format === 'league' ? 'Spielplan neu auslosen' : 'Paarungen ändern'}</button>}
      </div>
      {free.length > 0 && <section><h2>{free.length === 1 ? 'Ein Platz ist' : `${free.length} Plätze sind`} noch frei</h2>
        <p class="hint">Tippe auf einen Platz, sobald das Profil da ist. Erst dann lassen sich seine Matches spielen.</p>
        <div class="chips">{free.map((p) => <button key={p} onClick={() => setPlace(p)}><Plus size={20} />{profile(p).name}</button>)}</div></section>}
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
      <section><h2>Teilnehmer</h2>
        <div class="chips">{t.players.map((p) => <button key={p} onClick={() => setPlace(p)}><Avatar id={p} size={28} />{profile(p).name}{t.open?.[p] && ' (frei)'}</button>)}</div></section>
      <button class="quiet danger" onClick={() => { if (!sure) return setSure(true); removeTour(t.id); back(); }}><Trash2 size={20} />{sure ? 'Wirklich löschen? Die Trophäe geht verloren, die Matches bleiben in der Statistik.' : 'Turnier löschen'}</button>
      {open && !bull && <Sheet title={`${name(open.a)} gegen ${name(open.b)}`} onClose={() => setOpen(undefined)}>
        {unchecked(open) && <p>Dieses Match wurde schon auf einem anderen Gerät gespielt. Es zählt, sobald der Admin es geprüft hat.</p>}
        {open.winner && <p>Kampflos für {name(open.winner)} gewertet.</p>}
        {spotsIn.length > 0 && <p>Dieses Match lässt sich erst spielen, wenn beide ein Profil haben.</p>}
        {spotsIn.map((p) => <button key={p} class="primary" onClick={() => { setOpen(undefined); setPlace(p); }}>{profile(p).name} besetzen</button>)}
        {!spotsIn.length && [open.a!, open.b!].map((p, i) => <button key={p} class={i ? '' : 'primary'} onClick={() => start(i ? [open.b!, open.a!] : [open.a!, open.b!])}>{profile(p).name} beginnt</button>)}
        {!spotsIn.length && <button onClick={() => setBull(true)}>Ausbullen</button>}
        <h3>Kampflos werten</h3>
        <div class="actions">{[open.a!, open.b!].map((p) => <button key={p} onClick={() => { save('tours', { ...t, walkovers: { ...t.walkovers, [open.id]: p } }); setOpen(undefined); }}>Sieg für {profile(p).name}</button>)}
          {open.winner && <button onClick={() => { const { [open.id]: _x, ...w } = t.walkovers; save('tours', { ...t, walkovers: w }); setOpen(undefined); }}>Wertung aufheben</button>}</div>
      </Sheet>}
      {open && bull && <Bulls title="Ausbullen" order={[open.a!, open.b!]} groups={[[open.a!, open.b!]]} onClose={() => setBull(false)} onDone={start} />}
      {place && t.players.includes(place) && <PlaceSheet t={t} id={place} played={took.has(place)} onClose={() => setPlace(undefined)} />}
      {drawing && <DrawSheet t={t} onClose={() => setDrawing(false)} />}
    </Page>
  );
}
