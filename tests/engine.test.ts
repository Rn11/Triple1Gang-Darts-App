import { describe, expect, it } from 'vitest';
import { awards } from '../src/engine/awards';
import type { Dart, Mult } from '../src/engine/board';
import { checkouts, oneDartFinish } from '../src/engine/checkout';
import { fit } from '../src/engine/fit';
import { addAction, applyBull, bullFor, firstOrder, isHole8Check, newLeg, nextOrder, ragequit, replaceDart, replay, undo } from '../src/engine/match';
import { fromRow, pack, toRow } from '../src/engine/pack';
import { blankCheck, callRest, detect, detectInLeg, detectTurn, finishTier, laySingle, misdialed, street, thrown111, wrongField } from '../src/engine/specials';
import { crownTitles, crowns } from '../src/engine/crowns';
import { crossed, landmarks, newRecords } from '../src/engine/records';
import { computeStats, form, loadStats, matchesFilter, prepareStats, saveStats, targetOf } from '../src/engine/stats';
import { addDart, fieldsFor, newTraining, progress, trainingResult, trainingValue, undoDart, type Training } from '../src/engine/training';
import { buildTournament, type Lookup, type Tournament } from '../src/engine/tournament';
import { DEFAULT_CONFIG, type Action, type Config, type Hero, type Match } from '../src/engine/types';

const d = (t: string): Dart => {
  if (t === 'BULL') return { s: 25, m: 2 };
  const m = ({ D: 2, T: 3 }[t[0]] ?? 1) as Mult;
  return { s: Number(m > 1 ? t.slice(1) : t), m };
};
const ds = (s: string) => s.split(' ').map(d);
const match = (cfg: Partial<Config> = {}, players = ['a', 'b']): Match => {
  const c = { ...DEFAULT_CONFIG, legs: 1, ...cfg };
  return { id: 'm', at: 1, players, cfg: c, legs: [newLeg(c, players)] };
};
const play = (m: Match, s: string | Action[]) => (typeof s === 'string' ? ds(s) : s).reduce((x, a) => addAction(x, a), m);

describe('Zwischenspeicher', () => {
  const fresh = (m: Match) => replay(JSON.parse(JSON.stringify({ ...m, done: 1 })) as Match);
  it('liefert nach jedem Dart, Zurücknehmen und Korrigieren dasselbe wie eine volle Berechnung', () => {
    let m = match({ start: 60, legs: 2 });
    const same = () => expect(replay(m)).toEqual(fresh(m));
    for (const t of ['20', 'D20', 'NEU', '5', '15', 'D20', 'NEU', '20', '1', 'D3']) {
      m = t === 'NEU' ? { ...m, legs: [...m.legs, newLeg(m.cfg, ['b', 'a'])] } : addAction(m, d(t));
      same();
    }
    m = replaceDart(m, 1, 0, 0, d('19')).match;
    same();
    for (let i = 0; i < 6; i++) { m = undo(m); same(); }
  });
  it('zählt Beiträge aus mehreren Matches zusammen, auch beim zweiten Mal', () => {
    const list = ['T20 20 5 1 2 3 T20 T20 T20', '20 20 20 0 0 0 T19 19 1'].map((x, i) => ({ ...play(match(), x), id: 'm' + i }));
    const one = computeStats(list, 'a');
    expect(one.darts).toBe(12);
    expect(one.over[180]).toBe(1);
    expect(one.bestTurn).toEqual({ value: 180, match: 'm0' });
    expect(computeStats(list, 'a')).toEqual(one);
  });
});

describe('Gepackte Matches', () => {
  it('lesen, kopieren und speichern sich wie vorher', () => {
    const bounce = { s: 0, m: 1, x: 'bounce' } as const;
    const m = { ...play(match({ start: 60 }), [d('20'), d('BULL'), bounce, { s: 0, m: 1 }, d('T20')]), done: 5 };
    m.legs[0].turns.push({ p: 'weg', a: [d('1')] });
    const before = JSON.parse(JSON.stringify(m));
    const view = replay(before);
    const p = pack(m);
    expect(JSON.parse(JSON.stringify(p))).toEqual(before);
    expect({ ...p }).toEqual(before);
    expect(structuredClone(p)).toEqual(before);
    expect(replay(p)).toEqual(view);
    expect(undo(p)).toEqual(undo(before));
  });
  it('lässt offene Matches unberührt', () => {
    const m = match();
    const { legs } = m;
    expect(pack(m).legs).toBe(legs);
  });
  it('kommen mit Statistik unverändert aus dem Speicher des Geräts zurück', () => {
    const m: Match & { mod?: number } = { ...play(match({ start: 60, legs: 1 }), [d('20'), d('5'), { s: 0, m: 1, x: 'wood' }, d('T20'), d('1'), d('1'), d('3'), d('D16')]), done: 5, mod: 7 };
    const before = JSON.parse(JSON.stringify(m));
    const p = pack(m);
    prepareStats(p, replay);
    const row = structuredClone(toRow(p, { app: 'x', legs: {}, order: [], score: {}, stats: saveStats(p) }));
    expect(typeof row.legs).toBe('string');
    const back = fromRow(row);
    loadStats(back, row.sum.stats);
    expect(JSON.parse(JSON.stringify(back))).toEqual(before);
    const never = () => { throw new Error('neu gerechnet'); };
    for (const who of [undefined, 'a', 'b']) expect(computeStats([back], who, never)).toEqual(computeStats([before], who));
    expect(fromRow(before)).toBe(before);
  });
  it('behalten ihre Schreibweise, so liegen sie auf den Geräten', () => {
    const all: Dart[] = [{ s: 0, m: 1 }];
    for (const s of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25]) for (const k of [1, 2, 3] as const) if (s < 25 || k < 3) all.push({ s, m: k });
    const m: Match = { ...match(), done: 1, legs: [{ order: ['a', 'b'], turns: [{ p: 'a', a: all }, { p: 'b', a: [d('T20'), { s: 0, m: 1, x: 'robin' }] }] }] };
    expect(toRow(pack(m), { app: '', legs: {}, order: [], score: {}, stats: '' }).legs).toBe('[{"order":["a","b"],"turns":["00lXDkWCjVBiUAhT@gS?fR>eQ=dP<cO;bN:aM9`L8_K7^J6]I5\\\\H4[G3ZF2YE1nm",{"p":"b","a":[{"s":20,"m":3},{"s":0,"m":1,"x":"robin"}]}]}]');
  });
});

describe('X01', () => {
  it('wechselt nach 3 Darts und zieht Punkte ab', () => {
    const v = replay(play(match(), 'T20 20 5 1'));
    expect(v.leg.score).toEqual({ a: 416, b: 500 });
    expect(v.leg.current).toBe('b');
  });
  it('überwirft bei Rest 1 und ohne Double', () => {
    let v = replay(play(match({ start: 40 }), '20 19'));
    expect(v.leg.turns[0].bust).toBe(true);
    expect(v.leg.score.a).toBe(40);
    v = replay(play(match({ start: 40 }), '20 20'));
    expect(v.leg.turns[0].bust).toBe(true);
    expect(replay(play(match({ start: 40, out: 'single' }), '20 20')).winner).toBe('a');
    expect(replay(play(match({ start: 60, out: 'master' }), 'T20')).winner).toBe('a');
    expect(replay(play(match({ start: 60 }), 'T20')).winner).toBeUndefined();
  });
  it('rechnet Handicaps pro Spieler', () => {
    const v = replay(match({ handicaps: { b: { start: -200, out: 'single' } } }));
    expect(v.leg.score).toEqual({ a: 501, b: 301 });
  });
  it('checkt über beide Löcher der 8 nur bei 16 Rest', () => {
    const hole: Dart = { s: 0, m: 1, x: 'hole', n: 8 };
    let m = match({ start: 16 });
    expect(isHole8Check(m.cfg, replay(m).leg, hole)).toBe(false);
    m = addAction(m, hole);
    expect(isHole8Check(m.cfg, replay(m).leg, hole)).toBe(true);
    expect(isHole8Check({ ...m.cfg, hole8: false }, replay(m).leg, hole)).toBe(false);
    expect(replay(addAction(m, { ...hole, c: 1 })).winner).toBe('a');
  });
});

describe('Rollback', () => {
  it('nimmt einen falschen Sieger zurück, auch über Legs', () => {
    let m = play(match({ start: 40, legs: 2 }), 'D20');
    expect(replay(m).legWins.a).toBe(1);
    m = { ...m, legs: [...m.legs, newLeg(m.cfg, nextOrder(m, replay(m)))] };
    expect(m.legs[1].order).toEqual(['b', 'a']);
    m = play(m, '1');
    m = undo(undo(m));
    expect(m.legs).toHaveLength(1);
    m = undo(m);
    expect(replay(m).legWins.a).toBe(0);
    expect(computeStats([m]).legs.of).toBe(0);
  });
  it('korrigiert alte Darts und verwirft nur, was nicht mehr passt', () => {
    const m = play(match(), '20 20 20 1 1 1 5');
    const r = replaceDart(m, 0, 0, 0, d('T20'));
    expect(r.dropped).toBe(0);
    expect(replay(r.match).leg.score).toEqual({ a: 501 - 100 - 5, b: 498 });
    const w = play(match({ start: 40 }), '1 1 1 2 2 2 5');
    const x = replaceDart(w, 0, 0, 0, d('D20'));
    expect(x.dropped).toBe(6);
    expect(replay(x.match).winner).toBe('a');
    expect(x.match.legs[0].turns).toHaveLength(1);
  });
  it('macht ein Match wieder offen, wenn der Siegdart korrigiert wird', () => {
    const m = { ...play(match({ start: 40 }), 'D20'), done: 5 };
    const r = replaceDart(m, 0, 0, 0, d('20'));
    expect(r.match.done).toBeUndefined();
    expect(replay(r.match).leg.score.a).toBe(20);
  });
});

describe('Sätze und Reihenfolge', () => {
  it('zählt Legs zu Sätzen', () => {
    let m = match({ start: 2, legs: 2, sets: 2 });
    for (let i = 0; i < 4; i++) {
      if (i) m = { ...m, legs: [...m.legs, newLeg(m.cfg, ['a', 'b'])] };
      m = play(m, 'D1');
    }
    const v = replay(m);
    expect(v.sets.a).toBe(2);
    expect(v.setOf).toEqual([0, 0, 1, 1]);
    expect(v.winner).toBe('a');
  });
  it('höchster Rest beginnt', () => {
    const m = play(match({ start: 60, legs: 2, legOrder: 'rest' }, ['a', 'b', 'c']), '20 0 0 1 0 0 2 0 0 D20');
    expect(nextOrder(m, replay(m))).toEqual(['b', 'c', 'a']);
  });
  it('bei gleichem Rest bullen nur die Betroffenen um ihre Plätze', () => {
    const order = ['a', 'b', 'c', 'd'];
    const cfg = { start: 60, legs: 2, legOrder: 'rest' as const };
    const tie = play(match(cfg, order), '20 0 0 5 0 0 1 0 0 1 0 0 D20');
    const who = (m: Match) => bullFor(m, replay(m));
    expect(who(tie)).toEqual([['c', 'd']]);
    expect(who({ ...tie, cfg: { ...tie.cfg, legOrder: 'rotate' } })).toEqual([]);
    expect(who({ ...tie, cfg: { ...tie.cfg, legOrder: 'bull' } })).toEqual([order]);
    expect(who(play(match(cfg, order), '20 0 0 1 0 0 5 0 0 5 0 0 D20'))).toEqual([['c', 'd']]);
    expect(who(play(match({ ...cfg, start: 40 }), 'D20'))).toEqual([]);
    expect(firstOrder(order, 'last', false, tie)).toEqual({ order: ['c', 'd', 'b', 'a'], bull: [['c', 'd']] });
    expect(firstOrder(['a', 'b', 'c'], 'last', false, tie).bull).toEqual([]);
    expect(firstOrder([...order, 'x'], 'last', false, tie)).toEqual({ order: ['x', 'c', 'd', 'b', 'a'], bull: [['c', 'd']] });
    expect(firstOrder([...order, 'x', 'y'], 'last', true, tie).bull).toEqual([['x', 'y'], ['c', 'd']]);
    expect(firstOrder(order, 'list', true, tie).bull).toEqual([]);
  });
  it('Ausbullen nach dem Beispiel von Max: S1 16, S2 8, S3 4, S4 16, S5 17, S6 gecheckt', () => {
    const order = ['s1', 's2', 's3', 's4', 's5', 's6'];
    const end = play(match({ start: 57, legs: 1, out: 'master' }, order), 'D20 1 0 D20 9 0 D20 13 0 D20 1 0 D20 0 0 T19');
    const { order: next, bull } = firstOrder(order, 'last', false, end);
    expect(next).toEqual(['s5', 's1', 's4', 's2', 's3', 's6']);
    expect(bull).toEqual([['s1', 's4']]);
    expect(applyBull(next, ['s4', 's1'])).toEqual(['s5', 's4', 's1', 's2', 's3', 's6']);
  });
  it('mehrere Gruppen mit gleichem Rest bullen getrennt und zählen einzeln', () => {
    const order = ['a', 'b', 'c', 'd', 'e'];
    const cfg = { start: 60, legs: 2, legOrder: 'rest' as const };
    const m = play(match(cfg, order), '20 0 0 5 0 0 1 0 0 1 0 0 5 0 0 D20');
    const groups = bullFor(m, replay(m));
    expect(groups).toEqual([['c', 'd'], ['b', 'e']]);
    const bulls = [['d', 'c'], ['b', 'e']];
    const next = bulls.reduce(applyBull, nextOrder(m, replay(m)));
    expect(next).toEqual(['d', 'c', 'b', 'e', 'a']);
    const two = { ...m, legs: [...m.legs, newLeg(m.cfg, next, bulls)] };
    expect(computeStats([two], 'c').bull).toEqual({ of: 1, won: 0, places: 2 });
    expect(computeStats([two], 'b').bull).toEqual({ of: 1, won: 1, places: 1 });
    expect(computeStats([two], 'a').bull.of).toBe(0);
  });
  it('Neueinsteiger beginnen und bullen aus', () => {
    const last = play(match({ start: 40 }), 'D20');
    expect(firstOrder(['a', 'b', 'x'], 'list', true, last)).toEqual({ order: ['x', 'a', 'b'], bull: [] });
    expect(firstOrder(['a', 'x', 'y'], 'list', true, last).bull).toEqual([['x', 'y']]);
  });
});

describe('Cricket, Killer, Rund um die Uhr', () => {
  it('Cricket schließt und punktet', () => {
    const v = replay(play(match({ mode: 'cricket' }), 'T20 T20 1 20 20 20 20'));
    expect(v.leg.score.a).toBe(60);
    expect(v.leg.marks.b[20]).toBe(3);
    expect(replay(play(match({ mode: 'cricket' }), 'T20 T19 T18 0 0 0 T17 T16 T15 0 0 0 BULL 25')).winner).toBe('a');
    expect(replay(play(match({ mode: 'cricket', cricket: 'cutthroat' }), 'T20 T20')).leg.score.b).toBe(60);
  });
  it('Killer nimmt Leben und überspringt Ausgeschiedene', () => {
    const m = match({ mode: 'killer', lives: 1 }, ['a', 'b', 'c']);
    m.legs[0].numbers = { a: 20, b: 19, c: 18 };
    const v = replay(play(m, 'D20 D19 0'));
    expect(v.leg.score.b).toBe(0);
    expect(v.leg.current).toBe('c');
    expect(replay(play(m, 'D20 D19 D18')).winner).toBe('a');
  });
  it('Rund um die Uhr endet mit Bull', () => {
    const m = match({ mode: 'atc' }, ['a']);
    expect(replay(play(m, Array.from({ length: 20 }, (_, i) => i + 1).join(' ') + ' 25')).winner).toBe('a');
  });
});

describe('Checkout', () => {
  it('kennt Standardwege', () => {
    expect(checkouts(170, 3, 'double')[0].darts).toEqual(ds('T20 T20 BULL'));
    expect(checkouts(169, 3, 'double')).toEqual([]);
    expect(checkouts(40, 3, 'double')[0].darts).toEqual(ds('D20'));
    expect(checkouts(100, 2, 'double')[0].darts).toEqual(ds('T20 D20'));
    expect(checkouts(180, 3, 'master')).toHaveLength(1);
    expect(oneDartFinish(60, 'double')).toBe(false);
    expect(oneDartFinish(60, 'master')).toBe(true);
  });
});

describe('Spezielle Würfe', () => {
  it.each([
    ['5 20 1', 'Chips'], ['3 19 7', 'Flips'], ['25 5 1', 'Zwiebelringe'], ['25 7 3', 'Zwiebelringe'],
    ['T20 5 1', 'Große Chips'], ['BULL 5 1', 'Große Zwiebelringe'], ['20 T5 1', 'Chips Cola'], ['19 D7 3', 'Flips kleine Cola'],
    ['20 5 T1', 'Chips mit extra Dip'], ['D19 7 D3', 'Mittelgroße Flips mit einer Prise Salz'],
    ['T20 T5 1', 'Große Chips Cola'], ['T20 T5 T1', 'Chips Royal'], ['BULL T5 T1', 'Zwiebelringe Royal'],
    ['D20 T5 1', 'Chips Shanghai'], ['5 1 0', 'Leere Chips-Tüte'], ['20 T20 20', 'Tonne'], ['T19 19 19', 'Quasi-Tonne'],
    ['T5 5 5', 'Mülltonne'], ['T1 1 1', 'Schottentonne'], ['T7 7 7', 'Casino-Tonne'], ['16 16 T16', '16er-Tonne'], ['7 7 7', 'Jackpot!'],
  ])('%s = %s', (t, name) => expect(detect(ds(t))?.name).toBe(name));
  it('erkennt Normales nicht', () => expect(detect(ds('20 20 5'))).toBeUndefined());
});

describe('DartPG', () => {
  const E: Action = { end: 1 };
  const pg = (a: Hero, b: Hero = { cls: 'warrior', skills: [] }, half = true) =>
    match({ mode: 'dartpg', heroes: { a, b }, halfMana: half });
  const sp = (m: Match) => replay(m).leg.score;
  it('gibt Mana pro Runde und startet mit Klassenwerten', () => {
    const v = replay(pg({ cls: 'mage', skills: [] }, undefined, false));
    expect(v.leg.score).toEqual({ a: 1200, b: 1000 });
    expect(v.leg.mana.a).toBe(4);
    expect(replay(play(pg({ cls: 'mage', skills: [] }, undefined, false), [d('T20'), d('T20'), d('1'), E])).leg.mana.a).toBe(6);
  });
  it('Blast, Double Time, All in', () => {
    const m = pg({ cls: 'mage', skills: ['blast', 'doubletime'] });
    expect(sp(play(m, [{ cast: 'blast' }, d('20')])).a).toBe(1200 - 66);
    expect(sp(play(m, [{ cast: 'doubletime' }, d('T20')])).a).toBe(1200 - 120);
    const r = pg({ cls: 'berserker', skills: ['allin'] });
    expect(sp(play(r, [{ cast: 'allin', v: 20 }, d('T20')])).a).toBe(1350 - 180);
    expect(sp(play(r, [{ cast: 'fury', v: 20 }, d('5')])).a).toBe(1350);
  });
  it('Chosen, Overdrive, One, Ricochet', () => {
    const r = (skill: 'chosen' | 'overdrive' | 'one' | 'ricochet', t: string) =>
      1150 - sp(play(pg({ cls: 'rogue', skills: [skill] }), [{ cast: skill }, ...ds(t)])).a;
    expect(r('chosen', '20 5 1')).toBe(60);
    expect(r('overdrive', '20 5 1')).toBe(46);
    expect(r('ricochet', '20 5 2')).toBe(42);
    const one = replay(play(pg({ cls: 'rogue', skills: ['one'] }), [{ cast: 'one' }, d('20')])).leg;
    expect(one.pg!.turn.finished).toBe(true);
    expect(one.score.a).toBe(1090);
  });
  it('Drain, Aegis und Curse', () => {
    const m = play(pg({ cls: 'vampire', skills: ['curse'] }), [{ cast: 'curse' }, d('20'), d('20'), d('20'), E]);
    expect(sp(m).b).toBe(1006);
    expect(sp(play(m, [d('20'), d('5')])).b).toBe(1006 + 20 - 5);
    const p = play(pg({ cls: 'vampire', skills: [] }, { cls: 'paladin', skills: [] }), [...ds('20 20 20'), E]);
    expect(sp(p).b).toBe(1300);
  });
  it('Wiederholen und Überwerfen', () => {
    const c = (cls: Hero['cls'], start: number): Match => {
      const m = pg({ cls, skills: [] });
      return { ...m, cfg: { ...m.cfg, handicaps: { a: { start } } } };
    };
    const w = play(c('warden', -900), [d('T20')]);
    expect(replay(w).leg.pg!.turn.redo).toEqual(['convergence']);
    expect(replay(play(w, [{ redo: 'convergence' }, d('BULL'), E])).winner).toBe('a');
    const t = play(c('trickster', -1150), [d('T20'), E]);
    expect(sp(t)).toEqual({ a: 50, b: 1010 });
    expect(replay(play(c('monk', -1080), [d('20'), E])).winner).toBe('a');
  });
  it('Malevolence wird am Rundenende abgerechnet', () => {
    const m = play(pg({ cls: 'berserker', skills: ['malevolence'] }), [{ cast: 'malevolence' }, ...ds('20 20 20'), E, ...ds('1 1 1'), E]);
    expect(sp(m).b).toBe(1000 - 3 + 20);
  });
  it('Foresight gibt einen vierten Dart', () => {
    const t = replay(play(pg({ cls: 'mage', skills: ['foresight'] }), [{ cast: 'foresight', v: 40 }, ...ds('20 20 1')])).leg.pg!.turn;
    expect(t.finished).toBe(false);
  });
});

describe('Statistik', () => {
  it('berechnet Average, Checkout- und Korrekturquote', () => {
    // a: 180, dann 141 aus
    const m = play(match({ start: 321 }), 'T20 T20 T20 0 0 0 T20 T19 D12');
    const s = computeStats([m], 'a');
    expect(s.x01).toEqual({ points: 321, darts: 6, turns: 2 });
    expect(s.over[140]).toBe(2);
    expect(s.over[180]).toBe(1);
    expect(s.checkout).toEqual({ hit: 1, of: 1 });
    expect(s.highestCheckout?.value).toBe(141);
    const f = computeStats([play(match({ start: 40 }), '1 7 D16')], 'a');
    expect(f.fix).toEqual({ hit: 1, of: 1 });
  });
});

describe('Turnier', () => {
  const T = (o: Partial<Tournament>): Tournament => ({
    id: 't', at: 0, name: 'T', format: 'ko', players: ['1', '2', '3', '4', '5', '6', '7'], cfg: DEFAULT_CONFIG,
    double: false, losers: false, rounds: 3, playoffs: 0, walkovers: {}, ...o,
  });
  const best: Lookup = (_i, a, b) => ({ winner: a < b ? a : b, legs: {} });
  it('K.-o. mit Freilos', () => {
    const v = buildTournament(T({}), best);
    expect(v.champion).toBe('1');
    expect(v.games).toHaveLength(7);
  });
  it.each([2, 3, 4, 5, 6, 8, 11, 16])('Losers-Bracket mit %i Spielern: jeder andere verliert genau zweimal', (n) => {
    const players = Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));
    for (const pick of [best, ((_i, a, b) => ({ winner: a > b ? a : b, legs: {} })) as Lookup]) {
      const v = buildTournament(T({ players, losers: true }), pick);
      expect(v.champion).toBeDefined();
      const lost: Record<string, number> = {};
      for (const g of v.games)
        if (g.winner && g.a !== '-' && g.b !== '-') {
          const l = g.winner === g.a ? g.b! : g.a!;
          lost[l] = (lost[l] ?? 0) + 1;
        }
      for (const p of players) if (p !== v.champion) expect(lost[p]).toBe(2);
    }
  });
  it('Liga: jede Paarung genau einmal, danach Playoffs', () => {
    const v = buildTournament(T({ format: 'league', playoffs: 4 }), best);
    const r = v.games.filter((g) => g.stage === 'round');
    expect(new Set(r.map((g) => [g.a, g.b].sort().join())).size).toBe(21);
    expect(r).toHaveLength(21);
    expect(v.games.filter((g) => g.id.startsWith('p-'))).toHaveLength(3);
    expect(v.champion).toBe('1');
  });
  it('Schweizer System ohne Wiederholungen, nächste Runde erst nach der vorigen', () => {
    const v = buildTournament(T({ format: 'swiss' }), best);
    const r = v.games.filter((g) => g.b !== '-');
    expect(new Set(r.map((g) => [g.a, g.b].sort().join())).size).toBe(9);
    expect(buildTournament(T({ format: 'swiss' }), () => undefined).games.every((g) => g.round === 1)).toBe(true);
  });
  it('Kampflos zählt', () => {
    const v = buildTournament(T({ players: ['a', 'b'], walkovers: { 'w1-0': 'b' } }), () => undefined);
    expect(v.champion).toBe('b');
  });
});

describe('Feedback zur ersten Version', () => {
  it.each([
    ['20 T20 D20', 'Shanghai!'], ['T20 D20 20', 'Shanghai!'], ['20 D20 T20', 'Shanghai!'], ['D7 7 T7', '7er-Shanghai'],
    ['1 1 5', 'Dartnotruf'], ['1 1 T5', 'SUPER DARTNOTRUF'],
  ])('%s = %s', (t, name) => expect(detect(ds(t))?.name).toBe(name));
  it.each(['D1 1 5', '1 1 D5', '25 25 D25'])('%s ist nichts Besonderes', (t) => expect(detect(ds(t.replace('D25', 'BULL')))).toBeUndefined());

  it('hält eine überworfene 180 getrennt fest', () => {
    const s = computeStats([play(match({ start: 181 }), 'T20 T20 T20')], 'a');
    expect(s.named).toEqual({ '180 (überworfen)': 1 });
    expect([s.over[180], s.overBust[180], s.busts]).toEqual([0, 1, 1]);
    expect(s.x01).toEqual({ points: 0, darts: 3, turns: 1 });
  });
  it('trennt Leerläufe beim Checken von denen beim Punkten', () => {
    const s = computeStats([play(match({ start: 100 }), '0 0 0 1 1 1 20 20 20 1 1 1 0 0 0')], 'a');
    expect(s.blank).toEqual({ scoring: 1, finish: 1 });
  });
  it('erkennt den Littler nur innerhalb einer Aufnahme', () => {
    const l = (t: string, cfg: Partial<Config> = { start: 40 }) => computeStats([play(match(cfg), t)], 'a').littler;
    expect(l('20 D10')).toEqual({ hit: 1, of: 1 });
    expect(l('0 20 D10')).toEqual({ hit: 1, of: 1 });
    for (const t of ['20 0', '20 10', '20 D6', '20 D15', '0 20 10', '20 0 D10']) expect(l(t), t).toEqual({ hit: 0, of: 1 });
    for (const t of ['0 0 20 1 1 1 D10', '20 5', '20 6', '20 D5', '0 0 0 1 1 1 D20']) expect(l(t), t).toEqual({ hit: 0, of: 0 });
    expect(l('20 D10', { start: 40, out: 'single' })).toEqual({ hit: 0, of: 0 });
    expect(l('20 20 D10', { start: 60 })).toEqual({ hit: 0, of: 0 });
  });
  it('liefert den Verlauf der Averages in zeitlicher Reihenfolge', () => {
    const a = { ...play(match({ start: 60 }), '20 D20'), id: 'neu', at: 9 };
    const b = { ...play(match({ start: 40 }), 'D20'), id: 'alt', at: 2 };
    const f = form([a, b, match({ mode: 'atc' })], ['a', 'b']);
    expect(f.map((p) => p.match)).toEqual(['alt', 'neu']);
    expect(f[1].avg).toEqual({ a: 90 });
  });
});

describe('Trophäen und Titel', () => {
  const T: Tournament = { id: 't', at: 1, name: 'Cup', format: 'ko', players: ['a', 'b', 'c'], cfg: DEFAULT_CONFIG, double: false, losers: false, rounds: 3, playoffs: 0, walkovers: {} };
  const best = (): Lookup => (_i, a, b) => ({ winner: a < b ? a : b, legs: {} });
  const won = (id: string, at: number, t = 'D20', players = ['a', 'b']) => ({ ...play(match({ start: 40 }, players), t), id, done: at });
  const done = (p: string, ms: Match[], ts: Tournament[] = []) => awards(p, ms, ts, best).titles.filter((t) => t.done).map((t) => t.id);
  it('gibt den Pokal nur dem Sieger', () => {
    expect(awards('a', [], [T], best).trophies).toEqual([T]);
    expect(done('a', [], [T])).toEqual(['cup1']);
    expect(awards('b', [], [T], best).trophies).toEqual([]);
    expect(awards('a', [], [T], () => () => undefined).trophies).toEqual([]);
  });
  it('zählt Serien und bricht sie bei einer Niederlage', () => {
    const five = [1, 2, 3, 4, 5].map((n) => won('m' + n, n));
    expect(done('a', five)).toContain('streak5');
    expect(done('a', [...five.slice(0, 4), won('x', 4.5, '0 0 0 D20'), five[4]])).not.toContain('streak5');
    expect(done('a', five.map((m) => ({ ...m, players: ['a'], legs: m.legs.map((l) => ({ ...l, order: ['a'] })) })))).not.toContain('streak5');
  });
  it('verliert den Titel, wenn der Wurf korrigiert wird', () => {
    const m = { ...play(match({ start: 220 }), 'T20 T20 T20 0 0 0 D20'), done: 1 };
    expect(done('a', [m])).toContain('max1');
    const fixed = replaceDart(m, 0, 0, 0, d('20')).match;
    expect(done('a', [{ ...fixed, done: 1 }])).not.toContain('max1');
  });
  it('zählt Snacks ohne leere Tüten und trennt Chips Shanghai vom Shanghai', () => {
    const m = { ...play(match({ start: 501 }), '20 5 1 5 1 0 D20 T5 1'), done: 1 };
    const t = (id: string) => awards('a', [m], [], best).titles.find((x) => x.id === id)!.have;
    expect(t('snacks')).toBe(2);
    expect(t('shanghai')).toBe(0);
  });
});

describe('Spezialwürfe der Version 2', () => {
  const first = (start: number, t: string, cfg: Partial<Config> = {}) => detectTurn(replay(play(match({ start, ...cfg }), t)).leg.turns[0])?.name;
  it('erkennt Big Fish und Little Fish nur als Check', () => {
    expect(first(170, 'T20 T20 BULL')).toBe('Big Fish');
    expect(first(501, 'T20 T20 BULL')).toBeUndefined();
    expect(first(110, 'T20 BULL')).toBe('Little Fish');
    expect(first(110, '0 T20 BULL')).toBe('Little Fish');
    expect(first(167, 'T19 T20 BULL')).toBe('Bullseye-Finish');
    expect(first(110, '20 BULL D20')).toBeUndefined();
    const s = computeStats([play(match({ start: 110 }), 'T20 BULL')], 'a');
    expect(s.named).toEqual({});
    expect(s.checks).toEqual({ 'Little Fish': 1, 'Bullseye-Finish': 1 });
  });
  it('gibt den Titel Big Fish genau für die 170', () => {
    const title = (m: Match) => awards('a', [{ ...m, done: 1 }], [], () => () => undefined).titles.find((t) => t.id === 'out170')!.done;
    expect(title(play(match({ start: 170 }), 'T20 T20 BULL'))).toBe(true);
    expect(title(play(match({ start: 180, out: 'master' }), 'T20 T20 T20'))).toBe(false);
  });
  it('zählt Versuche, Teilerfolge und Erfolge bei der 106', () => {
    const g = (t: string) => computeStats([play(match({ start: 106 }), t)], 'a').gag106;
    expect(g('D8 BULL D20')).toEqual([0, 0, 0, 1]);
    expect(g('D8 BULL 20')).toEqual([0, 0, 1, 0]);
    expect(g('D8 25 D20')).toEqual([0, 1, 0, 0]);
    expect(g('8 BULL D20')).toEqual([1, 0, 0, 0]);
    expect(g('T20 6 D20')).toEqual([0, 0, 0, 0]);
    expect(first(106, 'D8 BULL D20')).toBe('106!');
    expect(first(106, 'BULL D8 D20')).toBeUndefined();
  });
});

describe('Wünsche nach Version 0.7.0', () => {
  const stats = (start: number, t: string, cfg: Partial<Config> = {}) => computeStats([play(match({ start, ...cfg }), t)], 'a');
  it.each([
    ['1 1 0', 'Polizei'], ['4 0 4', 'ERROR 404'], ['0 5 5', 'ERROR 505'], ['19 3 T19', 'Schnapszahl-Wurf'], ['5 T18 20', 'Schnapszahl-Wurf'],
  ])('%s = %s', (t, name) => expect(detect(ds(t))?.name).toBe(name));
  it.each(['D1 0 1', '4 T4 0', '19 19 T3', '20 18 5', '1 0 1', '0 1 1', '1 5 1', '5 1 1', '1 1 4'])('%s ist nichts Besonderes', (t) => expect(detect(ds(t))).toBeUndefined());

  it('erkennt besondere Finishes nur als Check und zählt sie nebeneinander', () => {
    expect(stats(80, 'D20 D20').checks).toEqual({ 'Tops-Tops': 1, 'Double-Double': 1 });
    expect(stats(80, '0 T16 D16').checks).toEqual({ 'Triple-Double': 1 });
    expect(stats(95, 'T19 D19').checks).toEqual({ 'Triple-Double': 1 });
    expect(stats(170, 'T20 T20 BULL').checks).toEqual({ 'Big Fish': 1, 'Bullseye-Finish': 1 });
    expect(stats(301, 'D20 D20 BULL').checks).toEqual({});
    const shanghai = stats(120, '20 T20 D20');
    expect([shanghai.named, shanghai.checks]).toEqual([{ 'Shanghai!': 1 }, { 'Triple-Double': 1 }]);
    expect(stats(174, 'T20 T20 T18', { out: 'master' }).finishes).toEqual({ 80: 1, 100: 1, 120: 1, 140: 1, 160: 1 });
  });
  it('stuft Checks nach Höhe und Darts ab', () => {
    const tier = (start: number, t: string, cfg: Partial<Config> = {}) => finishTier(replay(play(match({ start, ...cfg }), t)).leg.turns[0]);
    expect([tier(40, 'D20'), tier(40, '0 0 D20'), tier(100, 'T20 D20'), tier(130, 'T20 T20 D5'), tier(174, 'T20 T20 T18', { out: 'master' })]).toEqual([1, 2, 3, 4, 5]);
  });
  it('zählt die 106 über zwei Aufnahmen als Quasi 106', () => {
    const q = (start: number, t: string) => stats(start, t).quasi106;
    expect(q(146, '20 20 D8 1 1 1 BULL D20')).toBe(1);
    expect(q(126, '20 D8 BULL 1 1 1 D20')).toBe(1);
    expect(q(106, 'D8 BULL D20')).toBe(0);
    expect(q(146, '20 20 D8 1 1 1 0 BULL D20')).toBe(0);
    expect(q(106, 'D8 BULL 0 1 1 1 D20')).toBe(0);
  });
  it('hält falsche Doubles fest, auch beim Überwerfen', () => {
    expect(stats(20, 'D6').wrong).toEqual({ 'D6 statt D10': 1 });
    expect(stats(8, 'D18').wrong).toEqual({ 'D18 statt D4': 1 });
    expect(stats(20, 'D10').wrong).toEqual({});
    expect(stats(20, 'D6', { out: 'single' }).wrong).toEqual({});
    expect(stats(100, 'D20').wrong).toEqual({});
  });
  it('zählt taktische Nullen nur beim Punkten und nicht bei Triple 0', () => {
    expect(stats(501, 'T20 0 20').tactical).toBe(1);
    expect(stats(501, '0 0 0').tactical).toBe(0);
    expect(stats(170, 'T20 0 20').tactical).toBe(0);
    expect(stats(501, '4 0 4').tactical).toBe(1); // zählt auch neben ERROR 404
  });
  it('zählt Ausrufe aus alten Matches weiter', () => {
    const x = (k: 'oops' | 'curse') => ({ s: 0, m: 1 as Mult, x: k });
    expect(computeStats([play(match(), [x('oops'), x('curse')])], 'a').specials).toEqual({ oops: 2 });
  });
  it('kennt die angesagten Restzahlen', () => {
    expect([222, 1111, 187, 123, 257].map((n) => callRest(n)?.name)).toEqual(['Schnapszahl 222!', 'Schnapszahl 1111!', '187!', '1, 2, 3!', 'Akk!']);
    expect([22, 180, 121, 0].map(callRest)).toEqual([undefined, undefined, undefined, undefined]);
    expect(thrown111({ open: false, scored: 111 })).toBeDefined();
    expect(thrown111({ open: false, scored: 3 })).toBeUndefined();
  });
  it('erkennt die Straße in jeder Reihenfolge, aber nur mit dem Werfer', () => {
    expect(street({ a: 204, b: 202, c: 203 }, 'c')?.sub).toBe('204, 203, 202');
    expect(street({ a: 204, b: 202, c: 203, d: 50 }, 'd')).toBeUndefined();
    expect(street({ a: 204, b: 204, c: 203 }, 'a')).toBeUndefined();
  });
  it('merkt sich die kürzesten Legs je Startpunktzahl und vergibt den Neun-Darter', () => {
    const m = { ...play(match(), 'T20 T20 T20 1 1 1 T20 T20 T20 1 1 1 T20 T19 D12'), done: 1 };
    const s = computeStats([m], 'a');
    expect([s.short501?.value, s.short301]).toEqual([9, undefined]);
    const a = awards('a', [m], [], () => () => undefined);
    expect(a.titles.find((t) => t.id === 'nine')).toMatchObject({ done: true, kind: 'hard' });
    expect(a.milestones.find((t) => t.id === 't20')).toMatchObject({ have: 7, stage: 0 });
  });
  it('findet neue Rekorde, aber keinen im ersten Match', () => {
    const s = (t: string, start = 40) => stats(start, t);
    const none = computeStats([], 'a');
    expect(newRecords(['a'], [s('D20')], [none], none)).toEqual([]);
    const r = newRecords(['a'], [s('T20 D20', 100)], [s('D20')], s('T20 T20 BULL', 170));
    expect(r.find((x) => x.label === 'Finish')).toMatchObject({ value: 100, old: 40, all: false });
    expect(newRecords(['a'], [s('T20 T20 BULL', 170)], [s('D20')], s('D20')).find((x) => x.label === 'Finish')).toMatchObject({ all: true });
  });
});

describe('Wünsche nach Version 0.8.0', () => {
  it('erkennt TRIPLE 1 GANG und TRIPLE 5 GANG', () => {
    expect(detect(ds('T1 T1 T1'))?.name).toBe('TRIPLE 1 GANG!');
    expect(detect(ds('T5 T5 T5'))?.name).toBe('TRIPLE 5 GANG!');
    expect(detect(ds('T5 T5 T1'))).toBeUndefined();
    expect(detect(ds('T7 T7 T7'))).toBeUndefined();
  });

  it('nennt den Double-Double-Weg, stört aber kein Finish mit einem Dart', () => {
    const has = (rest: number, darts: number, out: 'double' | 'master' | 'single', limit = 3) => checkouts(rest, darts, out, limit).some((r) => r.darts.length === 2 && r.darts[0].m === 2 && r.darts[1].m === 2 && r.darts[0].s === r.darts[1].s);
    for (let n = 11; n <= 20; n++) expect(has(n * 4, 2, 'double')).toBe(true);
    expect(checkouts(64, 3, 'double').map((r) => r.darts)).toContainEqual(ds('D16 D16'));
    expect(checkouts(100, 3, 'double').map((r) => r.darts)).toContainEqual(ds('BULL BULL'));
    expect(has(64, 1, 'double')).toBe(false);
    expect(has(40, 3, 'double')).toBe(false);
    expect(has(40, 3, 'double', 12)).toBe(true);
    expect(checkouts(64, 3, 'double')[0].darts).toEqual(checkouts(64, 3, 'double', 1)[0].darts);
  });

  it('zählt Double-Double neben Tops-Tops als Finish', () => {
    const checks = (start: number, s: string) => computeStats([{ ...play(match({ start }), s), done: 2 }], 'a').checks;
    expect(checks(64, 'D16 D16')).toEqual({ 'Double-Double': 1 });
    expect(checks(80, 'D20 D20')).toEqual({ 'Tops-Tops': 1, 'Double-Double': 1 });
    expect(checks(60, 'D10 D20')).toEqual({});
  });

  it('rechnet die Check-out-Quote je Feld, die Summen passen zur Gesamtquote', () => {
    const s = computeStats([{ ...play(match({ start: 40 }), '20 0 0 1 1 1 D10'), done: 2 }], 'a');
    expect(s.aimed).toEqual({ D20: 1, D10: 3 });
    expect(s.checkedOn).toEqual({ D10: 1 });
    const sum = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
    expect([sum(s.aimed), sum(s.checkedOn)]).toEqual([s.checkout.of, s.checkout.hit]);
    expect(targetOf(60, 'master')).toBe('T20');
    expect(targetOf(50, 'double')).toBe('D25');
    expect(targetOf(20, 'single')).toBe('20');
    expect(targetOf(20, 'single', d('D10'))).toBe('D10');
  });

  it('hält das Ausbullen fest, in alten Matches ab dem zweiten Leg', () => {
    const cfg = { ...DEFAULT_CONFIG, start: 40, legs: 2, legOrder: 'bull' as const };
    const m: Match = { id: 'm', at: 1, done: 2, players: ['a', 'b'], cfg, legs: [{ ...newLeg(cfg, ['b', 'a']), bull: ['b', 'a'] }] };
    const two = play({ ...play(m, 'D20'), legs: [...play(m, 'D20').legs, newLeg(cfg, ['a', 'b'])] }, 'D20');
    expect(computeStats([two], 'a').bull).toEqual({ of: 2, won: 1, places: 3 });
    expect(computeStats([pack(two)], 'b').bull).toEqual({ of: 2, won: 1, places: 3 });
    expect(computeStats([{ ...play(match({ start: 40 }), 'D20'), done: 2 }], 'a').bull.of).toBe(0);
  });

  it('nimmt DartPG nicht in „alle Spielmodi“ auf', () => {
    const list = (['x01', 'dartpg', 'cricket'] as const).map((mode) => match({ mode }));
    const modes = (f: Parameters<typeof matchesFilter>[1]) => list.filter((m) => matchesFilter(m, f)).map((m) => m.cfg.mode);
    expect(modes({})).toEqual(['x01', 'cricket']);
    expect(modes({ tour: 'none' })).toEqual(['x01', 'cricket']);
    expect(modes({ mode: 'dartpg' })).toEqual(['dartpg']);
  });

  it('findet runde Zahlen, auch die Million', () => {
    expect(crossed(999_990, 1_000_010, 1000)).toBe(1_000_000);
    expect(crossed(2_999_999, 3_000_000, 1000)).toBe(3_000_000);
    expect(crossed(990, 1010, 1000)).toBe(1000);
    expect(crossed(1000, 1010, 1000)).toBeUndefined();
    expect(crossed(90, 110, 1000)).toBeUndefined();
    const s = (darts: number) => ({ ...computeStats([]), darts });
    expect(landmarks(['a', 'b'], [s(6), s(9)], [s(400), s(995)], s(9990))).toEqual([
      { p: undefined, n: 10000, unit: 'geworfener Dart', dart: 10 }, { p: 'b', n: 1000, unit: 'geworfener Dart', dart: 5 }]);
  });
});

describe('Wünsche nach Version 0.11.0', () => {
  /** Aufnahmen von a, b wirft dazwischen daneben */
  const solo = (start: number, t: string, cfg: Partial<Config> = {}) => play(match({ start, out: 'master', ...cfg }, ['a']), t);
  const story = (start: number, t: string, cfg: Partial<Config> = {}) => {
    const { turns } = replay(solo(start, t, cfg)).leg;
    return detectInLeg(turns, turns.length - 1, cfg.out ?? 'master').map((x) => x.name);
  };
  it.each([
    ['5 1 5', 'ÖLF! ÖLF!'], ['1 5 5', 'ÖLF! ÖLF!'], ['1 1 5', 'Dartnotruf'], ['1 1 T5', 'SUPER DARTNOTRUF'],
    ['T5 0 1', 'Nur eine Cola'], ['0 D3 7', 'Nur eine Prise Salz'], ['0 T3 7', 'Nur extra Dip'], ['D7 T3 0', 'Nur eine kleine Cola und extra Dip'], ['5 0 1', 'Leere Chips-Tüte'], ['3 7 0', 'Leere Flips-Tüte'],
  ])('%s = %s', (t, name) => expect(detect(ds(t))?.name).toBe(name));
  it.each(['T5 5 1', 'D5 5 1'])('%s ist kein ÖLF', (t) => expect(detect(ds(t))).toBeUndefined());
  it('erkennt, wenn sich jemand verwählt', () => {
    for (const t of ['1 5 1', '5 1 1', '1 0 1', '0 1 1', '1 1 4', '1 T5 1']) expect(misdialed(ds(t)), t).toBe(true);
    for (const t of ['1 1 5', '1 1 0', '1 1 T5', '1 1 2', '1 1 1', '1 1 20', '4 1 1', 'D1 1 4', '20 5 1', '1 1']) expect(misdialed(ds(t)), t).toBe(false);
  });
  it('trennt Triple 0 beim Punkten von Fehlversuchen beim Check', () => {
    const t = (start: number) => replay(solo(start, '0 0 0')).leg.turns[0];
    expect([blankCheck(t(60), 'x01'), blankCheck(t(61), 'x01'), blankCheck(t(301), 'x01'), blankCheck(t(3), 'killer'), blankCheck(t(20), 'cricket')]).toEqual([true, false, false, true, false]);
  });
  it('kennt falsche Triples und Doubles, auch bei Double-Double, aber nicht im Zweifel', () => {
    const w = (t: string, rest: number, out: 'double' | 'master' | 'single' = 'master', left = 3) => wrongField(d(t), rest, out, left);
    expect(w('T1', 60)).toBe('T1 statt T20');
    expect(w('T5', 60)).toBe('T5 statt T20');
    expect(w('T20', 60)).toBeUndefined();
    expect(w('T19', 60)).toBeUndefined(); // liegt nicht daneben
    expect(w('T1', 60, 'double')).toBeUndefined();
    expect(w('D1', 80)).toBe('D1 statt D20');
    expect(w('D5', 80, 'double')).toBe('D5 statt D20');
    expect(w('D1', 80, 'double', 1)).toBeUndefined(); // mit einem Dart geht kein Double-Double
    expect(w('D20', 80)).toBeUndefined();
    expect(w('D19', 80)).toBeUndefined();
    // 30 Rest bei Master Out: D15 oder T10
    expect(w('D10', 30)).toBeUndefined();
    expect(w('D6', 30)).toBeUndefined();
    expect(w('D2', 30)).toBe('D2 statt D15');
    expect(w('T6', 30)).toBe('T6 statt T10');
    expect(w('T15', 30)).toBeUndefined();
    expect(w('D10', 30, 'double')).toBe('D10 statt D15');
    expect(w('D1', 80, 'single')).toBeUndefined();
  });
  it('erkennt Fabi nur in der ersten Aufnahme und in der richtigen Reihenfolge', () => {
    expect(story(301, '20 5 19')).toEqual(['Fabi, bist du es?']);
    expect(story(501, '5 20 19')).toEqual(['Fabi, bist du es?']);
    expect(story(301, '19 5 20')).toEqual(['Signature-Wurf (20, 5, 19)']);
    expect(story(301, 'T20 5 19')).toEqual([]);
    expect(story(301, '1 2 3 20 5 19')).toEqual(['Signature-Wurf (20, 5, 19)']);
  });
  it('merkt, wenn jemand mehrmals nur die 7 trifft', () => {
    expect(story(501, '7 T7 7')).toEqual([]);
    expect(story(501, '7 T7 7 20 20 20 T7 7 7')).toEqual(['FRÄNKSETÄNK']);
    expect(story(501, '7 T7 7 7 7 0')).toEqual([]);
  });
  it('hält nur weit entfernte Felder beim Überwerfen für einen Rechenfehler', () => {
    expect(story(3, '19')).toEqual(['MATHE-MANN!']);
    expect(story(8, '16')).toEqual(['MATHE-MANN!']);
    expect(story(20, '20', { out: 'double' })).toEqual(['SINGLE OUT!!1']); // Double vergessen
    expect(story(3, '20')).toEqual([]); // liegt neben der 1
    expect(story(3, '19', { out: 'single' })).toEqual([]); // liegt neben der 3
    expect(story(12, '2 1 1 D13')).toEqual([]); // neben der 4
    expect(story(40, '19')).toEqual([]); // nicht überworfen
  });
  it('lobt gelegte Checks aus einem Rest, der nicht zu checken war', () => {
    expect(story(166, '7 T20 T17')).toEqual(['Gut gelegt!']);
    expect(story(200, 'T20 T20 D20')).toEqual(['Gut gelegt!']);
    expect(story(160, 'T20 T20 0')).toEqual([]);
    expect(story(166, '7 20 20')).toEqual([]);
  });
  it('zählt Singles zum Legen', () => {
    for (const t of ['12', '14', 'D9', 'T9', '0']) expect(laySingle(d(t), 25, 'master'), t).toBe('miss');
    expect(laySingle(d('9'), 25, 'master')).toBe('hit');
    expect(laySingle(d('0'), 40, 'master')).toBeUndefined();
    expect(laySingle(d('20'), 100, 'master')).toBeUndefined();
    expect(computeStats([solo(25, '0 9 D8')], 'a').lay).toEqual({ hit: 1, of: 2 });
  });
  it('stellt schwere Titel ans Ende und zählt OVER 9000! erst über 9000', () => {
    const { titles } = awards('a', [], [], () => () => undefined);
    const hard = titles.map((t) => t.kind === 'hard');
    expect(hard.slice(hard.indexOf(true)).every(Boolean)).toBe(true);
    expect(titles.find((t) => t.id === 'over9000')!.goal).toBe(9001);
  });
});

describe('Wünsche nach Version 0.12.0', () => {
  const stats = (start: number, t: string, players = ['a']) => computeStats([play(match({ start }, players), t)], 'a');
  const math = (start: number, t: string, players = ['a'], cfg: Partial<Config> = {}) => computeStats([play(match({ start, ...cfg }, players), t)], 'a').named['MATHE-MANN!'] ?? 0;
  it('zählt ein Double mit dem ersten Dart im Leg, aber nur dort', () => {
    expect(stats(501, 'D7 1 2 D7 1 2').named).toMatchObject({ 'DOUBLE IN!': 1, 'Schon am checken': 2 });
    expect(stats(501, 'BULL 1 2').named).toEqual({ 'DOUBLE IN!': 1 });
    expect(stats(501, '1 D7 2').named['DOUBLE IN!']).toBeUndefined();
  });
  it('zählt Doubles beim Scoring einzeln, unter 171 Rest nicht mehr', () => {
    expect(stats(501, '1 D20 D20').named).toEqual({ 'Schon am checken (D20)': 2 });
    expect(stats(171, '1 D20 1').named).toEqual({});
    expect(stats(501, '2 T20 BULL').named).toEqual({});
  });
  it('hält auch fest, was selten oder nie einen Effekt hat', () => {
    expect(stats(501, '1 0 5').tactical).toBe(1);
    expect(stats(501, '1 5 1').named).toEqual({ 'Verwählt!': 1 });
    expect(stats(501, 'T20 T17 0').named).toEqual({ 'Schnapszahl 111!': 1 });
    expect(stats(301, '20 20 20 20 20 19 20 20 18', ['b', 'c', 'a']).named['Straße!']).toBe(1);
    expect(stats(501, '20 5 T20 T20 20 5 0 0 0 0 0 0').ditto).toBe(1);
  });
  it('hält einen Split nicht für einen Rechenfehler', () => {
    const out = 'double' as const;
    expect(math(10, '2 0 0', ['a'], { out })).toBe(0);
    expect(math(10, '15', ['a'], { out })).toBe(0); // wollte die 2, traf die 15
    expect(math(8, '16', ['a'], { out })).toBe(1); // die D4 umgeht niemand
  });
  it('verlangt mit dem letzten Dart das Double, wenn ein anderer checken könnte', () => {
    const two = ['b', 'a'];
    expect(math(40, '0 0 0 20 10 2', two)).toBe(1);
    expect(math(40, '0 0 0 20 10 D5', two)).toBe(0);
    expect(math(40, '0 0 0 20 10 20', two)).toBe(0); // überworfen, aber neben der 5
    expect(math(40, '20 10 2')).toBe(0); // allein
    expect(math(40, '0 0 0 20 10 2', two, { handicaps: { b: { start: 400 } } })).toBe(0); // b kann nicht checken
  });
  it('kennt Checks nur mit Bulls und vergibt die Titel dazu', () => {
    expect(stats(150, 'BULL BULL BULL').bulls).toEqual({ 150: 1 });
    expect(stats(125, '25 BULL BULL').bulls).toEqual({ 125: 1 });
    expect(stats(110, 'T20 BULL').bulls).toEqual({});
    const m = { ...play(match({ start: 150 }), 'BULL BULL BULL'), done: 1 };
    const got = awards('a', [m], [], () => () => undefined).titles.filter((t) => t.done).map((t) => t.id);
    expect(got).toContain('bull150');
    expect(got).not.toContain('bulls');
  });
  it('unterscheidet die Bestellungen', () => {
    const have = (t: string) => Object.fromEntries(awards('a', [{ ...play(match(), t), done: 1 }], [], () => () => undefined).titles.filter((x) => ['cola', 'cola2', 'dip', 'saltbae', 'xxl', 'asia', 'royal1', 'royal2', 'royal3'].includes(x.id) && x.have).map((x) => [x.id, x.have]));
    expect(have('T20 T5 T1')).toEqual({ royal1: 1 });
    expect(have('20 T5 1')).toEqual({ cola: 1 });
    expect(have('T20 D5 T1')).toEqual({ cola2: 1, dip: 1, xxl: 1 });
    expect(have('T20 5 1')).toEqual({ xxl: 1 });
    expect(have('D20 T5 D1')).toEqual({ cola: 1, saltbae: 1 });
    expect(have('20 D5 T1')).toEqual({ asia: 1 });
    expect(have('0 T5 T1')).toEqual({});
    expect(have('BULL T7 T3')).toEqual({ royal3: 1 });
  });
  it('gibt Kronen nur dem Besten, bei Gleichstand allen Besten, und nimmt sie wieder', () => {
    const career = (p: string, t1: number, short?: number) => {
      const c = awards(p, [], [], () => () => undefined).career;
      return { ...c, s: { ...c.s, fields: { 1: [0, 0, t1] as [number, number, number] }, short501: short ? { value: short, match: 'm' } : undefined } };
    };
    const c = crowns({ a: career('a', 60, 20), b: career('b', 70, 20), c: career('c', 49, 21) });
    expect(c.king1).toEqual({ holders: ['b'], value: 70 });
    expect(c.fast501).toEqual({ holders: ['a', 'b'], value: 20 });
    expect(c.king5.holders).toEqual([]);
    expect(crowns({ a: career('a', 71), b: career('b', 70) }).king1.holders).toEqual(['a']);
    expect(crowns({ a: career('a', 49) }).king1.holders).toEqual([]);
    expect(crownTitles(c, 'a', (_k, n) => String(n)).filter((t) => t.done).map((t) => t.id)).toEqual(['fast501']);
  });
});

describe('Größe der Spielerfelder', () => {
  it('passt immer in die Fläche', () => {
    for (const [w, h] of [[650, 720], [510, 540], [784, 470], [340, 190], [350, 290]]) for (let n = 1; n <= 16; n++) {
      const f = fit(w, h, n, 3, [1.15, 1.15]);
      const rows = Math.ceil(n / f.cols);
      if (f.min) continue; // scrollt
      expect(f.rest * 0.8 * rows).toBeLessThan(h);
      expect(f.rest * 1.4 * f.cols).toBeLessThan(w);
    }
  });
  it('macht einzelne Zeilen größer, ohne über das Feld hinauszugehen', () => {
    const lines = [1.9, 1.15, 1.15];
    for (const [w, h] of [[344, 220], [396, 380], [784, 600], [640, 700], [960, 980]]) for (const n of [1, 2, 4, 9]) for (const size of [0.5, 1.3, 2]) {
      const f = fit(w, h, n, 3, lines, 'auto', { rest: size, name: size, lines: lines.map(() => size) });
      if (f.min) continue; // wird gescrollt
      const rows = Math.ceil(n / f.cols);
      const ch = (h - 6 * (rows - 1)) / rows;
      const text = f.name * [1.4, ...lines].slice(0, f.lines + 1).reduce((a, x, i) => a + x * f.sizes[i], 0);
      expect(f.row ? Math.max(text, f.rest * 0.8) : text + f.rest * 0.8).toBeLessThanOrEqual(ch - 8);
    }
    expect(fit(650, 720, 2, 3, [1.15], 'auto', { rest: 0.5, name: 1, lines: [1] }).rest).toBeLessThan(fit(650, 720, 2, 3, [1.15]).rest);
  });
  it('nutzt ein Tablet mit zwei Spielern aus', () => expect(fit(650, 720, 2, 3, [1.15, 1.15]).rest).toBeGreaterThan(200));
  it('hält die gewählte Anordnung ein', () => {
    const lines = [1.9, 1.15, 1.15];
    expect(fit(650, 720, 9, 3, lines, 'grid').cols).toBe(3);
    for (let n = 1; n <= 16; n++) {
      expect(fit(650, 720, n, 3, lines, 'list').cols).toBe(1);
      expect(fit(350, 290, n, 3, lines, 'two').cols).toBe(Math.min(n, 2));
    }
  });
  it('behält Average und Darts bei wenigen Spielern auf dem Tablet', () => {
    for (const [w, h] of [[650, 720], [784, 470], [790, 560], [1180, 900]]) for (const n of [1, 2]) expect(fit(w, h, n, 3, [1.15, 1.15]).lines).toBe(2);
  });
  it('lässt Zeilen weg, bevor die Schrift zu klein wird', () => {
    expect(fit(650, 720, 2, 3, [1.9, 1.15, 1.15]).lines).toBe(3);
    const f = fit(510, 540, 8, 3, [1.9, 1.15, 1.15], 'list');
    expect(f.lines).toBeLessThan(3);
    expect(f.name).toBeGreaterThanOrEqual(15);
  });
});

describe('Training', () => {
  const base = { id: 't', at: 1, player: 'a', out: 'double' as const, mix: false };
  const throwAll = (t: Training, s: string) => ds(s).reduce(addDart, t);
  it('Scoring endet nach den gewählten Aufnahmen', () => {
    const t = throwAll(newTraining({ ...base, kind: 'scoring', rounds: 2, fields: [] }), 'T20 T20 T20 20 1 0 5 5 5');
    expect(progress(t).over).toBe(true);
    const r = trainingResult(t);
    expect([r.points, r.darts, r.best, r.over[180], r.triples, r.misses]).toEqual([201, 6, 180, 1, 3, 1]);
    expect(trainingValue(t)).toBe(100.5);
    expect(progress(undoDart(t))).toMatchObject({ turn: 1, over: false });
  });
  it('Check-outs wechseln nach dem Treffer oder drei Darts das Feld', () => {
    let t = newTraining({ ...base, kind: 'checkout', rounds: 2, fields: ds('D16 D20') });
    expect(t.rounds).toBe(4);
    t = throwAll(t, '16 D16');
    expect(progress(t)).toMatchObject({ turn: 1, darts: [], target: d('D20') });
    t = throwAll(t, '20 0 5');
    expect(progress(t)).toMatchObject({ turn: 2, target: d('D16') });
    t = throwAll(t, 'D16 D20');
    expect(progress(t).over).toBe(true);
    const r = trainingResult(t);
    expect(r.check).toEqual({ hit: 3, of: 7 });
    expect(r.fields).toEqual({ D16: { hit: 2, of: 3 }, D20: { hit: 1, of: 4 } });
    expect(r.first).toBe(2);
  });
  it('bietet nur Felder an, mit denen man checken darf', () => {
    expect(fieldsFor('double')).toHaveLength(21);
    expect(fieldsFor('master')).toHaveLength(41);
    expect(fieldsFor('single')).toHaveLength(21);
  });
  it('mischt je Durchgang, jedes Feld kommt gleich oft', () => {
    const t = newTraining({ ...base, kind: 'checkout', rounds: 3, fields: fieldsFor('double'), mix: true });
    for (let r = 0; r < 3; r++) expect(new Set(t.targets.slice(r * 21, r * 21 + 21)).size).toBe(21);
  });
});

describe('Wünsche nach Version 0.14.0', () => {
  const solo = (start: number, t: string, cfg: Partial<Config> = {}, players = ['a']) => computeStats([play(match({ start, ...cfg }, players), t)], 'a');
  const named = (...x: Parameters<typeof solo>) => Object.keys(solo(...x).named).filter((k) => k !== 'DOUBLE IN!');
  it('erkennt Souverän und Deuxty-deux, aber nicht über zwei Aufnahmen', () => {
    for (const [t, name] of [['20 20 20', 'Souverän!'], ['19 19 19', 'Souverän!'], ['1 20 1', 'Deuxty-deux'], ['20 1 1', 'Deuxty-deux']]) expect(detect(ds(t))?.name, t).toBe(name);
    for (const t of ['20 20 19', '20 20 T20', '18 18 18', 'T20 1 1', '20 1 D1']) expect(['Souverän', 'Deuxty-deux'], t).not.toContain(detect(ds(t))?.kind);
    expect(named(501, '5 20 20 20 5 1')).not.toContain('Souverän!');
  });
  it('erkennt SINGLE OUT statt MATHE-MANN', () => {
    expect(named(19, '19')).toEqual(['SINGLE OUT!!1']);
    expect(named(40, '20 20', { out: 'master' })).toEqual(['SINGLE OUT!!1']);
    expect(named(19, '19', { out: 'single' })).toEqual([]);
    expect(named(18, '19')).toEqual([]);
    expect(named(40, 'D20')).toEqual([]);
  });
  it('hält absichtliches Überwerfen nicht für einen Rechenfehler', () => {
    expect(named(40, '20 13 19')).toEqual([]); // 7 Rest, holt sich die 40 zurück
    expect(named(40, '20 18 T19')).toEqual([]); // 2 Rest
    expect(named(63, 'T20 19')).toEqual([]); // 3 Rest
  });
  it('erkennt einen falschen Rest und trennt Verlesen von Verrechnen', () => {
    for (const out of ['double', 'master'] as const) {
      expect(named(38, 'D20', { out }), out).toEqual(['Verlesen!']);
      expect(named(58, '20 D20', { out }), out).toEqual(['MATHE-MANN!']);
      expect(named(63, 'T20 0 0', { out }), out).toEqual(['MATHE-MANN!']);
      expect(named(63, 'T20 0', { out }), out).toEqual([]); // läuft noch
    }
    expect(solo(38, 'D20').wrong).toEqual({});
    expect(named(38, 'T20')).toEqual([]); // wollte mit der Single 20 die D9 stellen
    expect(named(63, 'T20 T1', { out: 'master' })).toEqual([]); // aus Spaß
    expect(named(63, 'T1 T20', { out: 'master' })).toEqual([]);
    for (const [rest, t] of [[61, 'T20'], [60, 'T20'], [99, 'T20 0 0'], [77, 'T20 0 0'], [65, 'T15 0 0'], [57, 'T17 0 0'], [63, 'T13 0 0']] as const) expect(named(rest, t), `${t} bei ${rest}`).not.toContain('MATHE-MANN!');
  });
  it('zählt Fabis Wurf auch später im Leg, aber getrennt', () => {
    expect(named(501, '20 5 19')).toEqual(['Fabi, bist du es?']);
    expect(named(501, '1 2 4 19 20 5')).toEqual(['Signature-Wurf (20, 5, 19)']);
  });
  it('erkennt den Ragequit nur, wenn der Aussteiger allein angefangen hätte und alle anderen bleiben', () => {
    // a checkt, b hat 60, c 40, d 20
    const last = { ...play(match({ start: 60 }, ['b', 'c', 'd', 'a']), '0 0 0 20 0 0 20 20 0 20 D20'), done: 1 };
    expect(replay(last).winner).toBe('a');
    expect(ragequit(last, ['c', 'd', 'a'])).toBe('b');
    expect(ragequit(last, ['a', 'c', 'd'])).toBeUndefined(); // andere Reihenfolge
    expect(ragequit(last, ['b', 'd', 'a'])).toBeUndefined(); // c war nicht dran
    expect(ragequit(last, ['c', 'd', 'e'])).toBeUndefined();
    expect(ragequit(last, ['c', 'd'])).toBeUndefined();
    const tied = { ...play(match({ start: 60 }, ['b', 'c', 'a']), '0 0 0 0 0 0 20 D20'), done: 1 };
    expect(ragequit(tied, ['c', 'a'])).toBeUndefined();
    const next = { ...play(match({ start: 40 }, ['c', 'd', 'a']), 'D20'), id: 'n', done: 2, quit: 'b' };
    expect(fromRow(JSON.parse(JSON.stringify(toRow(pack(next), { app: '', legs: {}, order: [], score: {}, stats: '' })))).quit).toBe('b');
    expect(awards('b', [next], [], () => () => undefined).career.quits).toBe(1);
  });
});
