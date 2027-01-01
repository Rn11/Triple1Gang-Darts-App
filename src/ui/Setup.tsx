import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowDown, ArrowUp, GripVertical, Plus, X } from 'lucide-preact';
import { CLASSES, CLASS_IDS, SKILLS, SKILL_IDS, skillsOf, type SkillId } from '../engine/dartpg-data';
import { applyBull, firstOrder, keepTies, newLeg, ragequit, startFor } from '../engine/match';
import { DEFAULT_CONFIG, MODE_NAMES, OUT_NAMES, type Config, type Hero, type LegOrder, type Match, type Mode, type OutMode } from '../engine/types';
import { NOT_MAIN } from './Checks';
import { UNIT } from './Game';
import { TEST, activeProfiles, db, endOf, isMain, lastMatch, longBreak, profile, saveMatch, set, sortedProfiles, uid, useDb, winnerOf } from '../store';
import { Avatar, Page, Seg, Sheet, Stepper, Toggle, swap } from './bits';
import { NewProfile } from './Profiles';

const MODES = Object.entries(MODE_NAMES) as [Mode, string][];
const OUTS = Object.entries(OUT_NAMES) as [OutMode, string][];
const PRESETS = [101, 201, 301, 501, 701];

export function ConfigEditor({ cfg, players, onChange }: { cfg: Config; players: string[]; onChange: (c: Config) => void }) {
  const put = (p: Partial<Config>) => onChange({ ...cfg, ...p });
  const [handi, setHandi] = useState(Object.values(cfg.handicaps).some((h) => h.start || h.out));
  const unit = { x01: 'Startpunkte', dartpg: 'SP', killer: 'Leben', cricket: 'Startpunkte', atc: 'Startzahl' }[cfg.mode];
  const step = { x01: 10, dartpg: 50, killer: 1, cricket: 10, atc: 1 }[cfg.mode];
  return (
    <>
      <section>
        <h2>Modus</h2>
        <Seg label="Modus" value={cfg.mode} options={MODES} onChange={(mode) => put({ mode, handicaps: {} })} />
        {cfg.mode === 'x01' && <>
          <div class="seg presets" role="group" aria-label="Startpunktzahl">
            {PRESETS.map((n) => <button key={n} aria-pressed={cfg.start === n} onClick={() => put({ start: n })}>{n}</button>)}
            <input aria-label="Eigene Startpunktzahl" inputMode="numeric" placeholder="Eigene" value={PRESETS.includes(cfg.start) ? '' : cfg.start} onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => put({ start: Math.min(9999, Math.max(2, Math.round(Number(e.currentTarget.value)) || 501)) })} />
          </div>
          <Seg label="Check-out" value={cfg.out} options={OUTS} onChange={(out) => put({ out })} />
          <Toggle label="8er-Loch-Check" hint="Beide Löcher der 8 bei 16 Rest zählen als Check" value={cfg.hole8} onChange={(hole8) => put({ hole8 })} />
        </>}
        {cfg.mode === 'cricket' && <Seg label="Wertung" value={cfg.cricket} onChange={(cricket) => put({ cricket })}
          options={[['standard', 'Standard'], ['cutthroat', 'Cut-Throat'], ['nopoints', 'Ohne Punkte']]} />}
        {cfg.mode === 'killer' && <>
          <p class="hint">Jeder bekommt eine Zahl zugelost. Mit dem eigenen Double wirst du Killer, danach kostet jedes Double eines Gegners ihn ein Leben. Triffst du als Killer dein eigenes Double, verlierst du selbst eins.</p>
          <Stepper label="Leben" value={cfg.lives} min={1} max={9} onChange={(lives) => put({ lives })} />
          <Toggle label="Single und Triple zählen auch" hint="Single 1, Double 2, Triple 3 Leben" value={cfg.killerAll} onChange={(killerAll) => put({ killerAll })} />
        </>}
        {cfg.mode === 'atc' && <p class="hint">Der Reihe nach 1 bis 20, zum Schluss Bull. Double und Triple zählen wie Single.</p>}
        {cfg.mode === 'dartpg' && <>
          <p class="hint">Master Out. Jeder spielt eine Klasse mit eigenen SP, Mana und bis zu 3 Special Darts.</p>
          <Toggle label="Mit halbem Mana starten" hint="Sonst beginnt jeder bei 0" value={cfg.halfMana} onChange={(halfMana) => put({ halfMana })} />
        </>}
      </section>
      <section>
        <h2>Format</h2>
        <Stepper label="Gewinnsätze" value={cfg.sets} min={1} max={15} onChange={(sets) => put({ sets })} />
        <Stepper label={cfg.sets > 1 ? 'Gewinnlegs pro Satz' : 'Gewinnlegs'} value={cfg.legs} min={1} max={25} onChange={(legs) => put({ legs })} />
        {(cfg.legs > 1 || cfg.sets > 1) && <label class="field"><span>Nächstes Leg beginnt</span>
          <select value={cfg.legOrder} onChange={(e) => put({ legOrder: e.currentTarget.value as LegOrder })}>
            <option value="rotate">der Nächste in der Reihe</option>
            <option value="rest">der mit dem schlechtesten Stand</option>
            <option value="bull">nach Ausbullen</option>
          </select></label>}
        {(cfg.legs > 1 || cfg.sets > 1) && cfg.legOrder === 'rest' && (cfg.mode === 'x01' || cfg.mode === 'dartpg') && <p class="hint">Bei gleichem Rest wird um die Plätze ausgebullt.</p>}
      </section>
      {players.length > 0 && <section>
        <Toggle label="Handicap" hint="Eigene Vorgabe pro Spieler" value={handi} onChange={(v) => { setHandi(v); if (!v) put({ handicaps: {} }); }} />
        {handi && players.map((p) => {
          const h = cfg.handicaps[p] ?? {};
          const upd = (x: typeof h) => put({ handicaps: { ...cfg.handicaps, [p]: { ...h, ...x } } });
          return (
            <div class="handicap" key={p}>
              <Stepper label={`${profile(p).name}: ${startFor(cfg, p)} ${unit}`} value={h.start ?? 0} step={step} min={-step * 100} max={step * 100} sign onChange={(start) => upd({ start })} />
              {cfg.mode === 'x01' && <Seg label={`Check-out für ${profile(p).name}`} value={h.out ?? cfg.out} options={OUTS} onChange={(out) => upd({ out })} />}
            </div>
          );
        })}
      </section>}
    </>
  );
}

export function HeroPicker({ hero, free, onChange }: { hero: Hero; free: boolean; onChange: (h: Hero) => void }) {
  const c = CLASSES[hero.cls];
  const pool = free ? SKILL_IDS : skillsOf(hero.cls);
  const flip = (s: SkillId) =>
    onChange({ ...hero, skills: hero.skills.includes(s) ? hero.skills.filter((x) => x !== s) : [...hero.skills, s].slice(-3) });
  return (
    <>
      <div class="classes" role="radiogroup" aria-label="Klasse">
        {CLASS_IDS.map((id) => (
          <button key={id} role="radio" aria-checked={id === hero.cls} onClick={() => onChange({ cls: id, skills: (free ? hero.skills : skillsOf(id)).slice(0, 3) })}>
            <b>{CLASSES[id].name}</b><small>{CLASSES[id].sp} SP</small>
          </button>
        ))}
      </div>
      <p class="hint"><b>{c.sp} SP, {c.maxMp} MP maximal, {c.mpr} MP pro Runde.</b> {c.passive}: {c.text}</p>
      <h3>Special Darts ({hero.skills.length} von {Math.min(3, pool.length)})</h3>
      <div class="skillpick">
        {pool.map((s) => (
          <button key={s} aria-pressed={hero.skills.includes(s)} onClick={() => flip(s)}>
            <b>{SKILLS[s].name}</b><i>{SKILLS[s].mp} MP</i><small>{SKILLS[s].text}</small>
          </button>
        ))}
      </div>
    </>
  );
}
export const heroOf = (cfg: Config, p: string): Hero => cfg.heroes[p] ?? { cls: 'warrior', skills: skillsOf('warrior').slice(0, 3) };

/** Spieler tippen sich nach Nähe zum Bull der Reihe nach ein. */
function BullSheet({ players, title, hint, onDone, onClose }: { players: string[]; title: string; hint?: string; onDone: (o: string[]) => void; onClose: () => void }) {
  const [o, setO] = useState<string[]>([]);
  const tap = (p: string) => {
    const n = o.includes(p) ? o.filter((x) => x !== p) : [...o, p];
    const left = players.filter((x) => !n.includes(x));
    setO(left.length === 1 && !o.includes(p) ? [...n, ...left] : n);
  };
  return (
    <Sheet title={title} onClose={onClose}>
      <p class="hint">Jeder wirft einen Dart auf Bull. Tippe die Spieler nacheinander an, der nächste am Bull zuerst.{hint && ` ${hint}`}</p>
      <div class="pick">
        {players.map((p) => (
          <button key={p} aria-pressed={o.includes(p)} onClick={() => tap(p)}><Avatar id={p} /><span>{profile(p).name}</span>{o.includes(p) && <b>{o.indexOf(p) + 1}.</b>}</button>
        ))}
      </div>
      <button class="primary" disabled={o.length < players.length} onClick={() => onDone(o)}>Reihenfolge übernehmen</button>
    </Sheet>
  );
}

/** Lässt jede Gruppe aus `groups` nacheinander ausbullen. `onDone` bekommt die fertige Reihenfolge und die Ergebnisse. */
export function Bulls({ order, groups, title, onDone, onClose }: { order: string[]; groups: string[][]; title: string; onDone: (order: string[], bulls: string[][]) => void; onClose: () => void }) {
  const [done, setDone] = useState<string[][]>([]);
  const who = groups[done.length];
  const places = who.map((p) => order.indexOf(p) + 1).sort((a, b) => a - b);
  return (
    <BullSheet key={done.length} players={who} title={groups.length > 1 ? `${title} (${done.length + 1} von ${groups.length})` : title} onClose={onClose}
      hint={who.length < order.length ? `Es geht um die Plätze ${places.slice(0, -1).join(', ')} und ${places[places.length - 1]}, alle anderen stehen fest.` : undefined}
      onDone={(o) => {
        const all = [...done, o];
        if (all.length < groups.length) setDone(all);
        else onDone(all.reduce(applyBull, order), all);
      }} />
  );
}

export function startMatch(cfg: Config, order: string[], tour?: Match['tour'], bulls?: string[][], test?: boolean): string {
  const last = tour || test || longBreak() ? undefined : lastMatch();
  const quit = last && ragequit(last, order);
  const m: Match = { id: test ? TEST : uid(), at: Date.now(), players: order, cfg, legs: [newLeg(cfg, order, bulls)], ...(tour ? { tour } : {}), ...(quit ? { quit } : {}) };
  saveMatch(m);
  // Wird das Spiel abgebrochen, steht diese Reihenfolge noch in „Neues Spiel“
  if (!tour && !test) set({ setup: { ...db.settings.setup, players: order, after: lastMatch()?.id, ties: undefined } });
  return m.id;
}

interface Drag {
  from: number;
  to: number;
  dy: number;
}
/** Zeilen am Griff ziehen. Mit Pointer Events statt HTML-Drag-and-drop, das geht per Finger nicht. */
function useSort(onMove: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<Drag>();
  const stop = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stop.current?.(), []);
  const grab = (from: number) => (e: PointerEvent) => {
    if (e.button || stop.current) return;
    e.preventDefault();
    const id = e.pointerId;
    const rows = [...list.current!.children].map((r) => { const b = r.getBoundingClientRect(); return { mid: b.top + b.height / 2, h: b.height }; });
    const startY = e.clientY;
    const startScroll = pageYOffset;
    let y = startY;
    let now: Drag = { from, to: from, dy: 0 };
    const update = () => {
      const first = rows[0].mid - rows[from].mid;
      const dy = Math.min(rows[rows.length - 1].mid - rows[from].mid, Math.max(first, y - startY + pageYOffset - startScroll));
      const mid = rows[from].mid + dy;
      const to = rows.filter((r, i) => (i < from ? r.mid + rows[from].h / 2 <= mid : i > from && r.mid - rows[from].h / 2 <= mid)).length;
      if (dy === now.dy && to === now.to) return;
      now = { from, to, dy };
      setDrag(now);
    };
    const move = (ev: PointerEvent) => { if (ev.pointerId === id) { y = ev.clientY; update(); } };
    // Am Bildschirmrand mitscrollen, sonst sind lange Listen nicht erreichbar
    const timer = setInterval(() => {
      const by = y < 90 ? -10 : y > innerHeight - 110 ? 10 : 0;
      if (by && y !== startY) { scrollBy(0, by); update(); }
    }, 16);
    const end = (ev?: PointerEvent) => {
      if (ev && ev.pointerId !== id) return;
      clearInterval(timer);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      stop.current = undefined;
      if (!ev) return;
      setDrag(undefined);
      if (ev.type === 'pointerup' && now.to !== from) onMove(from, now.to);
    };
    stop.current = () => end();
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    setDrag(now);
  };
  const shift = (i: number) => {
    if (!drag) return undefined;
    const { from, to, dy } = drag;
    const y = i === from ? `${dy}px` : i > from && i <= to ? '-100%' : i < from && i >= to ? '100%' : '';
    return y ? { transform: `translateY(${y})` } : undefined;
  };
  return { list, drag, grab, shift };
}

export function PlayerPicker({ players, onChange, note, children }: { players: string[]; onChange: (p: string[]) => void; note?: (p: string) => string | undefined; children?: ComponentChildren }) {
  const [adding, setAdding] = useState(false);
  const move = (i: number, by: number) => {
    const n = [...players];
    [n[i], n[i + by]] = [n[i + by], n[i]];
    onChange(n);
  };
  const { list, drag, grab, shift } = useSort((from, to) => {
    const n = [...players];
    n.splice(to, 0, ...n.splice(from, 1));
    onChange(n);
  });
  const free = sortedProfiles().filter((p) => !players.includes(p.id));
  return (
    <section>
      <h2>Spieler</h2>
      {players.length > 0 && <ol class={`order${drag ? ' sorting' : ''}`} ref={list}>
        {players.map((p, i) => (
          <li key={p} class={drag?.from === i ? 'held' : ''} style={shift(i)}>
            {players.length > 1 && <span class="grip" title="Ziehen zum Sortieren" aria-hidden="true" onPointerDown={grab(i)}><GripVertical size={22} /></span>}
            <Avatar id={p} size={36} /><span>{profile(p).name}{note?.(p) && <small>{note(p)}</small>}</span>
            <button class="icon" aria-label={`${profile(p).name} nach oben`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={20} /></button>
            <button class="icon" aria-label={`${profile(p).name} nach unten`} disabled={i === players.length - 1} onClick={() => move(i, 1)}><ArrowDown size={20} /></button>
            <button class="icon" aria-label={`${profile(p).name} entfernen`} onClick={() => onChange(players.filter((x) => x !== p))}><X size={20} /></button>
          </li>
        ))}
      </ol>}
      <div class="chips">
        {free.map((p) => <button key={p.id} onClick={() => onChange([...players, p.id])}><Avatar id={p.id} size={28} />{p.name}</button>)}
        <button onClick={() => setAdding(true)}><Plus size={20} />Neuer Spieler</button>
        {children}
      </div>
      {adding && <NewProfile onClose={(id) => { setAdding(false); if (id) onChange([...players, id]); }} />}
    </section>
  );
}

export function Setup() {
  const { settings } = useDb();
  const { cfg } = settings.setup;
  const players = settings.setup.players.filter((id) => activeProfiles().some((p) => p.id === id));
  const [bull, setBull] = useState<ReturnType<typeof firstOrder>>();
  const [hero, setHero] = useState<string>();
  // Beides gilt nur für dieses eine Spiel und wird nicht gemerkt
  const [rest, setRest] = useState(longBreak);
  const [test, setTestGame] = useState(false);
  const put = (x: Partial<typeof settings.setup>) => set({ setup: { ...settings.setup, players, ...x } });
  const min = cfg.mode === 'killer' || cfg.mode === 'dartpg' ? 2 : 1;
  const max = cfg.mode === 'killer' ? 20 : 16;
  const begin = (order: string[], bulls?: string[][]) => {
    const own = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => order.includes(k)));
    const heroes = cfg.mode === 'dartpg' ? Object.fromEntries(order.map((p) => [p, heroOf(cfg, p)])) : {};
    swap('game-' + startMatch({ ...cfg, handicaps: own(cfg.handicaps), heroes }, order, undefined, bulls, test));
  };
  const last = lastMatch();
  const how = rest ? 'bull' : settings.start;
  // Nach einem Match steht seine Reihenfolge schon in der Liste, auch wenn danach jemand geht oder ein Spiel abgebrochen wird
  const planned = !!last && settings.setup.after === last.id;
  const ties = planned ? keepTies(settings.setup.ties ?? [], settings.setup.players, players) : [];
  const fresh = players.filter((p) => !last?.players.includes(p));
  const change = (p: string[]) => put({ players: p, after: settings.setup.after, ties: keepTies(ties, players, p) });
  const end = last && last.players.length > 1 ? { ...endOf(last), winner: winnerOf(last) } : undefined;
  const note = (p: string) => {
    const unit = last && UNIT[last.cfg.mode];
    if (!end || !unit || !(p in end.score)) return undefined;
    return `Letztes Match: ${p === end.winner ? 'gewonnen' : `${unit} ${end.score[p]}`}`;
  };
  const start = () => {
    const f = planned && how === 'last' ? firstOrder([...fresh, ...players.filter((p) => !fresh.includes(p))], 'list', settings.newcomers, last, Math.random, ties)
      : firstOrder(players, players.length > 1 ? how : 'list', settings.newcomers, last, Math.random, ties);
    if (f.bull.length) setBull(f);
    else begin(f.order);
  };
  const problem = players.length < min ? (min === 2 ? 'Mindestens 2 Spieler wählen' : 'Spieler wählen') : players.length > max ? `Höchstens ${max} Spieler` : '';
  return (
    <Page title="Neues Spiel" foot={<button class="primary" disabled={!!problem} onClick={start}>{problem || (test ? 'Testspiel starten' : 'Spiel starten')}</button>}>
      {!isMain() && !test && <p class="hint">{NOT_MAIN}</p>}
      <PlayerPicker players={players} onChange={change} note={note} />
      {ties.length > 0 && how !== 'bull' && how !== 'random' && <p class="hint">Gleicher Rest im letzten Match: {ties.map((g) => g.map((p) => profile(p).name).join(' und ')).join(', ')}. Vor dem Start wird darum ausgebullt, außer du sortierst selbst um.</p>}
      {cfg.mode === 'dartpg' && players.length > 0 && <section>
        <h2>Klassen</h2>
        <div class="pick">
          {players.map((p) => {
            const h = heroOf(cfg, p);
            return <button key={p} onClick={() => setHero(p)}><Avatar id={p} /><span>{profile(p).name}<small>{CLASSES[h.cls].name}: {h.skills.map((s) => SKILLS[s].name).join(', ') || 'keine Special Darts'}</small></span></button>;
          })}
        </div>
      </section>}
      <ConfigEditor cfg={cfg} players={players} onChange={(c) => put({ cfg: c })} />
      {players.length > 1 && <section>
        <h2>Reihenfolge</h2>
        <label class="field"><span>Wer beginnt</span>
          <select value={how} onChange={(e) => { setRest(false); set({ start: e.currentTarget.value as typeof settings.start }); }}>
            <option value="list">wie oben sortiert</option>
            <option value="random">auslosen</option>
            <option value="bull">ausbullen</option>
            <option value="last">schlechtester Stand im letzten Match</option>
          </select></label>
        {rest && <p class="hint">Das letzte Spiel ist über 12 Stunden her, darum wird ausgebullt. {last && last.players.length > 1 && <>Nach dem letzten Match wäre die Reihenfolge: {firstOrder(last.players, 'last', false, last).order.map((p) => profile(p).name + (end && p !== end.winner && UNIT[last.cfg.mode] ? ` (${UNIT[last.cfg.mode]} ${end.score[p]})` : '')).join(', ')}. </>}Du kannst es hier umstellen.</p>}
        <Toggle label="Neueinsteiger fängt an" hint="Bei mehreren wird ausgebullt" value={settings.newcomers} onChange={(newcomers) => set({ newcomers })} />
      </section>}
      <section>
        <h2>Testspiel</h2>
        <Toggle label="Nur zum Testen" hint="Zählt nicht für Statistik, Titel, Rekorde und Reihenfolge und bleibt auf diesem Gerät. Im Spiel lassen sich Punktestände frei setzen." value={test} onChange={setTestGame} />
      </section>
      <button class="quiet" onClick={() => put({ cfg: { ...DEFAULT_CONFIG, heroes: cfg.heroes } })}>Alles auf Standard zurücksetzen</button>
      {bull && <Bulls title="Ausbullen" order={bull.order} groups={bull.bull} onClose={() => setBull(undefined)} onDone={begin} />}
      {hero && <Sheet title={profile(hero).name} onClose={() => setHero(undefined)}>
        <HeroPicker hero={heroOf(cfg, hero)} free={db.settings.freeSkills} onChange={(h) => put({ cfg: { ...cfg, heroes: { ...cfg.heroes, [hero]: h } } })} />
        <button class="primary" onClick={() => setHero(undefined)}>Fertig</button>
      </Sheet>}
    </Page>
  );
}
