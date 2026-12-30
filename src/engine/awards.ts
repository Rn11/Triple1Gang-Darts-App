import { replay, type MatchView } from './match';
import { GOOD_FROM, computeStats, type Rate, type Stats } from './stats';
import { buildTournament, type Lookup, type Tournament } from './tournament';
import type { Match, Mode } from './types';

/** Trophäen und Titel werden immer aus Matches und Turnieren berechnet, nie gespeichert. So stimmen sie auch nach Korrekturen. */
export interface Career {
  s: Stats;
  /** Gewonnene Turniere, neuestes zuerst */
  trophies: Tournament[];
  /** Längste Serie gewonnener Matches */
  streak: number;
  /** Modi mit mindestens einem Sieg */
  modes: Set<Mode>;
  /** Siege in Matches gegen andere, allein gewinnt jeder */
  duels: Rate;
}

interface TitleDef {
  name: string;
  text: string;
  goal: number;
  have: (r: Career) => number;
  /** Besonders schwer, wird hervorgehoben */
  hard?: true;
}
const sumOf = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
const named = (r: Career, re: RegExp) => Object.entries(r.s.named).reduce((n, [k, c]) => (re.test(k) ? n + c : n), 0);

const SNACKS = /^(?!Leere).*(Chips|Flips|Zwiebelringe)/;

/** Die Schlüssel stehen in den Profilen und dürfen sich nicht ändern. */
export const TITLES: Record<string, TitleDef> = {
  gang: { name: 'Ehrenmitglied der Gang', text: 'Wirf 111-mal die Triple 1', goal: 111, have: (r) => r.s.fields[1]?.[2] ?? 0 },
  gang2: { name: 'Ehrenpräsident der Gang', text: 'Wirf 1111-mal die Triple 1', goal: 1111, have: (r) => r.s.fields[1]?.[2] ?? 0, hard: true },
  five: { name: 'Ehrenmitglied der 5er-Gang', text: 'Wirf 555-mal die Triple 5', goal: 555, have: (r) => r.s.fields[5]?.[2] ?? 0 },
  five2: { name: 'Pate der 5er-Gang', text: 'Wirf 5555-mal die Triple 5', goal: 5555, have: (r) => r.s.fields[5]?.[2] ?? 0, hard: true },
  cup1: { name: 'Turniersieger', text: 'Gewinne ein Turnier', goal: 1, have: (r) => r.trophies.length },
  cup3: { name: 'Pokalsammler', text: 'Gewinne 3 Turniere', goal: 3, have: (r) => r.trophies.length },
  cup10: { name: 'Legende', text: 'Gewinne 10 Turniere', goal: 10, have: (r) => r.trophies.length },
  // Der Schlüssel stammt aus der Zeit, als die Schwellen niedriger waren, ebenso play50 und play250
  win10: { name: 'Siegertyp', text: 'Gewinne 100 Matches', goal: 100, have: (r) => r.s.matches.hit },
  win500: { name: 'Seriensieger', text: 'Gewinne 500 Matches', goal: 500, have: (r) => r.s.matches.hit },
  win1000: { name: 'Dominator', text: 'Gewinne 1000 Matches', goal: 1000, have: (r) => r.s.matches.hit, hard: true },
  win2500: { name: 'Endgegner', text: 'Gewinne 2500 Matches', goal: 2500, have: (r) => r.s.matches.hit, hard: true },
  play50: { name: 'Stammspieler', text: 'Spiele 500 Matches', goal: 500, have: (r) => r.s.matches.of },
  play250: { name: 'Urgestein', text: 'Spiele 1000 Matches', goal: 1000, have: (r) => r.s.matches.of },
  play5000: { name: 'Gehört zum Inventar', text: 'Spiele 5000 Matches', goal: 5000, have: (r) => r.s.matches.of, hard: true },
  play10000: { name: 'Wohnt am Oche', text: 'Spiele 10.000 Matches', goal: 10000, have: (r) => r.s.matches.of, hard: true },
  over9000: { name: 'OVER 9000!', text: 'Wirf über 9000 Darts', goal: 9001, have: (r) => r.s.darts },
  streak5: { name: 'Unaufhaltsam', text: 'Gewinne 5 Matches in Folge', goal: 5, have: (r) => r.streak },
  modes: { name: 'Allrounder', text: 'Gewinne in jedem der 5 Spielmodi', goal: 5, have: (r) => r.modes.size },
  max1: { name: 'Maximum', text: 'Wirf eine 180', goal: 1, have: (r) => r.s.named['180!'] ?? 0 },
  max10: { name: '180-Maschine', text: 'Wirf 10-mal die 180', goal: 10, have: (r) => r.s.named['180!'] ?? 0 },
  max100: { name: 'Maximalist', text: 'Wirf 100-mal die 180', goal: 100, have: (r) => r.s.named['180!'] ?? 0, hard: true },
  avg60: { name: 'Scharfschütze', text: 'Spiele ein X01-Match mit 60 Average', goal: 60, have: (r) => Math.floor(r.s.bestMatch?.value ?? 0) },
  out100: { name: 'Eiskalt', text: 'Checke 100 oder mehr', goal: 100, have: (r) => r.s.highestCheckout?.value ?? 0 },
  out170: { name: 'Big Fish', text: 'Checke die 170', goal: 1, have: (r) => r.s.checks['Big Fish'] ?? 0, hard: true },
  gag106: { name: '106!', text: 'Checke die 106 über D8, D25 und D20 in einer Aufnahme', goal: 1, have: (r) => r.s.gag106[3], hard: true },
  nine: { name: 'Neun-Darter', text: 'Gewinne ein 501-Leg mit 9 Darts', goal: 1, have: (r) => +((r.s.short501?.value ?? 99) <= 9), hard: true },
  six: { name: 'Sechs-Darter', text: 'Gewinne ein 301-Leg mit 6 Darts', goal: 1, have: (r) => +((r.s.short301?.value ?? 99) <= 6), hard: true },
  out160: { name: 'Hochseeangler', text: 'Checke 160 oder mehr', goal: 1, have: (r) => r.s.finishes[160], hard: true },
  quasi: { name: 'Quasi 106', text: 'Checke die 106 über D8, D25 und D20 in zwei Aufnahmen', goal: 1, have: (r) => r.s.quasi106 },
  tops: { name: 'Tops-Tops', text: 'Checke mit zwei D20 hintereinander', goal: 1, have: (r) => r.s.checks['Tops-Tops'] ?? 0 },
  tops20: { name: 'Tops-Model', text: 'Checke 20-mal mit zwei D20 hintereinander', goal: 20, have: (r) => r.s.checks['Tops-Tops'] ?? 0, hard: true },
  good: { name: 'Formstark', text: `Spiele 10 gute Matches (ab ${GOOD_FROM} Average)`, goal: 10, have: (r) => r.s.good[GOOD_FROM] },
  police: { name: 'Wachtmeister', text: 'Ruf 5-mal die Polizei', goal: 5, have: (r) => r.s.named.Polizei ?? 0 },
  error: { name: 'Systemfehler', text: 'Wirf einen ERROR 404 und einen ERROR 505', goal: 2, have: (r) => +!!r.s.named['ERROR 404'] + +!!r.s.named['ERROR 505'] },
  wrong: { name: 'Knapp daneben', text: 'Triff 25-mal das falsche Double oder Triple', goal: 25, have: (r) => sumOf(r.s.wrong) },
  littler: { name: 'Gelittlert', text: 'Schaffe einen Littler', goal: 1, have: (r) => r.s.littler.hit },
  nope: { name: 'Hat nicht gelittlert', text: 'Scheitere 5-mal am Littler', goal: 5, have: (r) => r.s.littler.of - r.s.littler.hit },
  notruf: { name: 'Leitstelle', text: 'Setze 5 Dartnotrufe ab, SUPER zählt mit', goal: 5, have: (r) => named(r, /dartnotruf/i) },
  shanghai: { name: 'Shanghai-Express', text: 'Wirf 20 Shanghais', goal: 20, have: (r) => named(r, /^(\d+er-)?Shanghai/) },
  snacks: { name: 'Snackmeister', text: 'Wirf 50 Portionen Chips, Flips oder Zwiebelringe', goal: 50, have: (r) => named(r, SNACKS) },
  snacks2: { name: 'Snackgroßmeister', text: 'Wirf 250 Portionen Chips, Flips oder Zwiebelringe', goal: 250, have: (r) => named(r, SNACKS) },
  snacks3: { name: 'Snack-Imperator', text: 'Wirf 1000 Portionen Chips, Flips oder Zwiebelringe', goal: 1000, have: (r) => named(r, SNACKS), hard: true },
  sides: { name: 'Nur was zu trinken', text: 'Bestell 10-mal nur die Beilagen', goal: 10, have: (r) => named(r, /^Nur /) },
  blank: { name: 'Luftikus', text: 'Wirf 10-mal Triple 0', goal: 10, have: (r) => r.s.blank.scoring + r.s.blank.finish },
  over180: { name: 'Zu viel des Guten', text: 'Überwirf dich mit einer 180', goal: 1, have: (r) => r.s.overBust[180] },
  robin: { name: 'Robin Hood', text: 'Triff mit einem Dart einen anderen', goal: 1, have: (r) => r.s.specials.robin ?? 0 },
  wood: { name: 'Holzfäller', text: 'Triff 25-mal das Holz', goal: 25, have: (r) => r.s.specials.wood ?? 0 },
  oelf: { name: 'Robbenflüsterer', text: 'Wirf 11-mal ÖLF! ÖLF!', goal: 11, have: (r) => r.s.named['ÖLF! ÖLF!'] ?? 0 },
  frank: { name: 'FRÄNKSETÄNK', text: 'Nimm das Casino aus: zwei Aufnahmen nur in der 7 im selben Leg', goal: 1, have: (r) => r.s.named['FRÄNKSETÄNK'] ?? 0, hard: true },
  fabi: { name: 'Fabi, bist du es?', text: 'Wirf 10-mal 20, 5, 19 oder 5, 20, 19 zu Beginn eines Legs', goal: 10, have: (r) => r.s.named['Fabi, bist du es?'] ?? 0 },
  math: { name: 'Mathe-Mann', text: 'Verrechne dich 5-mal', goal: 5, have: (r) => r.s.named['MATHE-MANN!'] ?? 0 },
  laid: { name: 'Architekt', text: 'Leg dir 25-mal aus einem unmöglichen Rest einen Check', goal: 25, have: (r) => r.s.named['Gut gelegt!'] ?? 0 },
};

/** Meilensteine in vier Stufen, von Bronze bis Diamant. */
export const STAGES = ['Bronze', 'Silber', 'Gold', 'Diamant'];
interface MilestoneDef {
  name: string;
  steps: [number, number, number, number];
  have: (r: Career) => number;
}
const MILESTONES: Record<string, MilestoneDef> = {
  chips: { name: 'Chips', steps: [100, 500, 1000, 5000], have: (r) => named(r, /^(?!Leere).*Chips/) },
  flips: { name: 'Flips', steps: [50, 250, 1000, 2500], have: (r) => named(r, /^(?!Leere).*Flips/) },
  tons: { name: 'Tonnen aller Art', steps: [50, 250, 1000, 2500], have: (r) => named(r, /tonne/i) },
  t1: { name: 'Triple 1', steps: [111, 555, 1111, 5555], have: (r) => r.s.fields[1]?.[2] ?? 0 },
  t20: { name: 'Triple 20', steps: [100, 1000, 5000, 10000], have: (r) => r.s.fields[20]?.[2] ?? 0 },
  tops: { name: 'Double 20', steps: [100, 500, 1000, 5000], have: (r) => r.s.fields[20]?.[1] ?? 0 },
  bull: { name: 'Bullseye', steps: [50, 250, 1000, 2500], have: (r) => r.s.fields[25]?.[1] ?? 0 },
  max: { name: '180er', steps: [5, 25, 100, 500], have: (r) => r.s.over[180] },
  high: { name: 'Finishes ab 100', steps: [5, 25, 100, 500], have: (r) => r.s.finishes[100] },
  wins: { name: 'Gewonnene Matches', steps: [100, 500, 1000, 2500], have: (r) => r.duels.hit },
  darts: { name: 'Geworfene Darts', steps: [1000, 10000, 50000, 100000], have: (r) => r.s.darts },
  zero: { name: 'Triple 0', steps: [25, 100, 500, 1000], have: (r) => r.s.blank.scoring + r.s.blank.finish },
};
export interface Milestone {
  id: string;
  name: string;
  steps: number[];
  have: number;
  /** Erreichte Stufen, 0 bis 4 */
  stage: number;
}

export interface Title {
  id: string;
  name: string;
  text: string;
  have: number;
  goal: number;
  done: boolean;
  hard: boolean;
}
export interface Awards {
  trophies: Tournament[];
  titles: Title[];
  milestones: Milestone[];
  career: Career;
}

export function awards(player: string, matches: Match[], tours: Tournament[], results: (t: Tournament) => Lookup, view: (m: Match) => MatchView = replay, winner = (m: Match) => view(m).winner): Awards {
  const mine = matches.filter((m) => m.done && m.players.includes(player)).sort((a, b) => a.done! - b.done!);
  const modes = new Set<Mode>();
  let streak = 0;
  let run = 0;
  const duels = { hit: 0, of: 0 };
  for (const m of mine) {
    if (m.players.length < 2) continue; // allein gewinnt jeder
    const won = winner(m) === player;
    duels.of++;
    if (won) duels.hit++;
    run = won ? run + 1 : 0;
    streak = Math.max(streak, run);
    if (won) modes.add(m.cfg.mode);
  }
  const trophies = tours.filter((t) => t.players.includes(player) && buildTournament(t, results(t)).champion === player).sort((a, b) => b.at - a.at);
  const r: Career = { s: computeStats(mine, player, view), trophies, streak, modes, duels };
  const titles = Object.entries(TITLES).map(([id, { name, text, goal, have, hard = false }]): Title => {
    const n = have(r);
    return { id, name, text, goal, have: Math.min(n, goal), done: n >= goal, hard };
  });
  return {
    trophies,
    career: r,
    milestones: Object.entries(MILESTONES).map(([id, { name, steps, have }]) => {
      const n = have(r);
      return { id, name, steps, have: n, stage: steps.filter((x) => n >= x).length };
    }),
    // Die besonders schweren ganz unten. Ohne sort, das hält in alten WebViews die Reihenfolge nicht
    titles: [...titles.filter((t) => !t.hard), ...titles.filter((t) => t.hard)],
  };
}
