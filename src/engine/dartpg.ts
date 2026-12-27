import { dartLabel, isBlack, neighbours, points, type Dart } from './board';
import { CLASSES, SKILLS, type ClassId, type SkillId } from './dartpg-data';
import { isDart, type Action, type Cast, type RedoVia } from './types';

export interface HeroState {
  cls: ClassId;
  skills: SkillId[];
  sp: number;
  mana: number;
}
export interface PgState {
  order: string[];
  heroes: Record<string, HeroState>;
  curses: { field: number; by: string }[];
  /** Punkte der laufenden Runde, für Malevolence */
  round: { p: string; scored: number; malevolence: boolean }[];
}

type SingleMod = 'blast' | 'doubletime' | 'allin' | 'chronoshift' | 'curse' | 'fury';
interface Live {
  d: Dart;
  mods: SingleMod[];
  field?: number;
  gain: number;
}
const TEMPORAL_COST = 5;

export interface PgTurn {
  live: Live[];
  values: number[];
  base: number;
  sp: number;
  mana: number;
  scored: number;
  bust: boolean;
  over: number;
  won: boolean;
  /** Keine weiteren Darts mehr in dieser Aufnahme */
  finished: boolean;
  ended: boolean;
  redo: RedoVia[];
  setups: SkillId[];
  pending: SingleMod[];
  pendingField?: number;
  foresight?: number;
  lateUsed: boolean;
  furyUsed: boolean;
}

export function startMana(cls: ClassId, half: boolean) {
  return half ? Math.floor(CLASSES[cls].maxMp / 2) : 0;
}

/** Mana gibt es zu Beginn der eigenen Aufnahme, eigene Flüche laufen dann aus. */
export function beginTurn(st: PgState, p: string) {
  const h = st.heroes[p];
  h.mana = Math.min(CLASSES[h.cls].maxMp, h.mana + CLASSES[h.cls].mpr);
  st.curses = st.curses.filter((c) => c.by !== p);
}

function values(st: PgState, p: string, live: Live[], setups: SkillId[], final: boolean): number[] {
  const { cls } = st.heroes[p];
  const focus = cls === 'marksman' && live.length > 2 && live[0].d.s > 0 && live.slice(1, 3).every((l) => l.d.s === live[0].d.s);
  const v = live.map((l, i) => {
    const { d } = l;
    let x = points(d);
    if (l.mods.includes('blast') && d.s > 0) {
      // Ein Double grenzt nur an das Single darunter, Single und Triple an je zwei Felder derselben Zahl.
      x = d.s === 25 ? 75 : (d.m === 2 ? 2 : 3) * d.s + neighbours(d.s)[0] + neighbours(d.s)[1];
    }
    if (l.mods.includes('doubletime')) x *= 2;
    if (l.mods.includes('allin')) x = d.s === l.field ? x * 3 : 0;
    if (l.mods.includes('fury')) x = d.s === l.field ? x * 2 : 0;
    if (focus && i === 2) x *= 2;
    return x;
  });
  if (final && setups.includes('ricochet')) {
    let worst = -1;
    live.forEach((l, i) => {
      if (l.d.s >= 1 && l.d.s <= 20 && (worst < 0 || v[i] < v[worst])) worst = i;
    });
    if (worst >= 0) v[worst] = Math.max(v[worst], ...neighbours(live[worst].d.s));
  }
  if (setups.includes('one')) v.forEach((_, i) => (v[i] *= 3));
  const best = v.indexOf(Math.max(...v));
  if (setups.includes('chosen')) v.forEach((_, i) => (v[i] = i === best ? v[i] * 3 : 0));
  if (setups.includes('overdrive') && best >= 0) v[best] *= 2;
  if (cls !== 'paladin')
    live.forEach((l, i) => {
      if (st.curses.some((c) => c.by !== p && c.field === l.d.s)) v[i] = -v[i];
    });
  return v;
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export function evalTurn(st: PgState, p: string, actions: Action[]): PgTurn {
  const h = st.heroes[p];
  const max = CLASSES[h.cls].maxMp;
  let live: Live[] = [];
  let mana = h.mana;
  let base = h.sp;
  let pending: SingleMod[] = [];
  let pendingField: number | undefined;
  let foresight: number | undefined;
  let ended = false;
  let lateUsed = false;
  let furyUsed = false;
  const setups: SkillId[] = [];
  const used = new Set<RedoVia>();

  for (const a of actions) {
    if (isDart(a)) {
      const gain = h.cls === 'mage' && a.m === 3 && !a.x && mana < max ? 1 : 0;
      mana += gain;
      live = [...live, { d: a, mods: pending, field: pendingField, gain }];
      pending = [];
      pendingField = undefined;
    } else if ('cast' in a) {
      if (a.late) lateUsed = true;
      if (a.cast === 'fury') furyUsed = true;
      else mana -= SKILLS[a.cast].mp;
      if (a.cast !== 'fury' && SKILLS[a.cast].kind === 'setup') {
        setups.push(a.cast);
        if (a.cast === 'distortion') base += a.v ?? 0;
        if (a.cast === 'foresight') foresight = a.v;
      } else if (a.late && live.length) {
        const l = live[live.length - 1];
        live = [...live.slice(0, -1), { ...l, mods: [...l.mods, a.cast as SingleMod], field: a.v ?? l.field }];
      } else {
        pending = [...pending, a.cast as SingleMod];
        pendingField = a.v ?? pendingField;
      }
    } else if ('redo' in a) {
      const last = live[live.length - 1];
      if (!last) continue;
      live = live.slice(0, -1);
      used.add(a.redo);
      mana = Math.max(0, mana - last.gain - (a.redo === 'second' ? SKILLS.second.mp : a.redo === 'temporal' ? TEMPORAL_COST : 0));
      // Ansagen gelten für die Wiederholung weiter
      pending = last.mods.filter((m) => m !== 'chronoshift');
      pendingField = last.field;
    } else ended = true;
  }

  let limit = setups.includes('one') ? 1 : 3;
  if (foresight && limit === 3) {
    for (const k of [1, 2])
      if (live.length >= k && sum(values(st, p, live.slice(0, k), setups, false)) === foresight) limit = 4;
  }
  const all = live.length >= limit;
  const v = live.length ? values(st, p, live, setups, all || ended) : [];
  const total = sum(v);
  const rest = base - total;
  const last = live[live.length - 1];
  const single = h.cls === 'monk';
  const mult = !last ? 0 : last.mods.includes('blast') ? 1 : last.mods.includes('doubletime') ? last.d.m * 2 : last.d.m;
  const won = rest === 0 && !!last && last.d.s > 0 && (single || mult >= 2);
  const bust = !won && live.length > 0 && rest < (single ? 1 : 2);

  const redo: RedoVia[] = [];
  if (last && !won && !ended) {
    if (h.cls === 'warrior' && last.d.x === 'bounce' && !used.has('fortitude')) redo.push('fortitude');
    if (h.cls === 'warden' && bust && !used.has('convergence')) redo.push('convergence');
    if (last.mods.includes('chronoshift')) redo.push('chronoshift');
    if (h.cls === 'chronoshifter' && mana >= TEMPORAL_COST && !used.has('temporal')) redo.push('temporal');
    if (h.skills.includes('second') && mana >= SKILLS.second.mp) redo.push('second');
  }
  return {
    live, values: v, base, mana, bust, won, ended, redo, setups, pending, pendingField, foresight, lateUsed, furyUsed,
    sp: bust ? base : rest,
    scored: bust ? 0 : total,
    over: bust ? Math.max(0, -rest) : 0,
    finished: won || bust || all,
  };
}

export type CastState = 'ok' | 'late' | 'used' | 'mana' | 'timing';

/** Kann die Fähigkeit jetzt aktiviert werden? 'late' = nur über Hindsight. */
export function castState(st: PgState, p: string, t: PgTurn, id: SkillId | 'fury'): CastState {
  const h = st.heroes[p];
  if (t.ended || t.won) return 'timing';
  if (id === 'fury') {
    if (t.furyUsed) return 'used';
    return t.finished || t.pending.length ? 'timing' : 'ok';
  }
  const s = SKILLS[id];
  if (s.kind === 'post') return 'timing';
  if (t.setups.includes(id) || t.pending.includes(id as SingleMod)) return 'used';
  if (h.mana < s.mp || t.mana < s.mp) return 'mana';
  if (s.kind === 'setup' ? !t.live.length : !t.finished && !t.pending.length) return 'ok';
  return h.cls === 'rogue' && !t.lateUsed && t.live.length > 0 && !t.bust ? 'late' : 'timing';
}

/** Schließt eine Aufnahme ab und wendet Effekte auf die Gegner an. Gibt Hinweise für die Anzeige zurück. */
export function commitTurn(st: PgState, p: string, t: PgTurn): string[] {
  const h = st.heroes[p];
  const notes: string[] = [];
  const foes = st.order.filter((o) => o !== p);
  const raise = (ids: string[], n: number, why: string) => {
    const hit = ids.filter((o) => st.heroes[o].cls !== 'paladin');
    hit.forEach((o) => (st.heroes[o].sp += n));
    if (hit.length && n > 0) notes.push(`${why}: Gegner +${n} SP`);
  };
  h.sp = t.sp;
  h.mana = Math.min(CLASSES[h.cls].maxMp, Math.max(0, t.mana));
  if (t.won) return notes;

  const darts = t.live.map((l) => l.d);
  for (const l of t.live)
    if (l.mods.includes('curse') && l.d.s > 0) {
      st.curses.push({ field: l.d.s, by: p });
      notes.push(`Curse: ${dartLabel({ s: l.d.s, m: 1 })} ist verflucht`);
    }
  if (h.cls === 'vampire' && t.scored >= 10) raise(foes, Math.floor(t.scored / 10), 'Drain');
  if (h.cls === 'trickster' && t.over > 0 && foes.length) {
    const lead = foes.reduce((a, b) => (st.heroes[b].sp < st.heroes[a].sp ? b : a));
    raise([lead], t.over, 'Misfire');
  }
  if (darts.length >= 3 && darts.every((d) => d.s > 0)) {
    if (h.cls === 'monk' && darts.every((d) => d.m === 1)) h.mana = Math.min(CLASSES.monk.maxMp, h.mana + 1);
    if (h.cls === 'necromancer') {
      if (darts.every(isBlack)) raise(foes, 10, 'Balance (Schwarz)');
      else if (!t.bust && !darts.some(isBlack) && h.sp - 20 >= 2) {
        h.sp -= 20;
        notes.push('Balance (Weiß): -20 SP');
      }
    }
  }
  st.round.push({ p, scored: t.scored, malevolence: t.setups.includes('malevolence') });
  if (st.round.length >= st.order.length) {
    const top = Math.max(...st.round.map((r) => r.scored));
    for (const r of st.round)
      if (r.malevolence && r.scored === top && st.round.filter((o) => o.scored === top).length === 1)
        raise(st.order.filter((o) => o !== r.p), 20, 'Malevolence');
    st.round = [];
  }
  return notes;
}

export const castNeeds = (c: Cast['cast']) => (c === 'fury' ? 'field' : SKILLS[c].ask);
