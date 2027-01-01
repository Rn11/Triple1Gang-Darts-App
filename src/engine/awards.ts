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
  /** Nach dem höchsten Rest ausgestiegen, siehe ragequit in match.ts */
  quits: number;
}

interface TitleDef {
  name: string;
  text: string;
  goal: number;
  have: (r: Career) => number;
  kind?: TitleKind;
}
/** `medium`: mittelschwer. `hard`: besonders schwer. `special`: einem aus der Gang gewidmet. `crown`: kann nur einer haben, siehe crowns.ts */
export type TitleKind = 'special' | 'crown' | 'medium' | 'hard';
const sumOf = (x: Record<string, number>) => Object.values(x).reduce((a, b) => a + b, 0);
const named = (r: Career, re: RegExp) => Object.entries(r.s.named).reduce((n, [k, c]) => (re.test(k) ? n + c : n), 0);

const SNACKS = /^(?!Leere).*(Chips|Flips|Zwiebelringe)/;

const DOUBLES = [...Array.from({ length: 20 }, (_, i) => `D${i + 1}`), 'D25'];
/** Doubles, die beim üblichen Weg über 40 und 32 drankommen, und das Bullseye */
const USUAL = /^D(20|10|5|16|8|4|2|1|25)$/;

/** Die Schlüssel stehen in den Profilen und dürfen sich nicht ändern. */
export const TITLES: Record<string, TitleDef> = {
  gang: { name: 'Ehrenmitglied der Gang', text: 'Wirf 111-mal die Triple 1', goal: 111, have: (r) => r.s.fields[1]?.[2] ?? 0 },
  gang2: { name: 'Ehrenpräsident der Gang', text: 'Wirf 1111-mal die Triple 1', goal: 1111, have: (r) => r.s.fields[1]?.[2] ?? 0, kind: 'hard' },
  five: { name: 'Ehrenmitglied der 5er-Gang', text: 'Wirf 555-mal die Triple 5', goal: 555, have: (r) => r.s.fields[5]?.[2] ?? 0 },
  five2: { name: 'Pate der 5er-Gang', text: 'Wirf 5555-mal die Triple 5', goal: 5555, have: (r) => r.s.fields[5]?.[2] ?? 0, kind: 'hard' },
  cup1: { name: 'Turniersieger', text: 'Gewinne ein Turnier', goal: 1, have: (r) => r.trophies.length },
  cup3: { name: 'Pokalsammler', text: 'Gewinne 3 Turniere', goal: 3, have: (r) => r.trophies.length },
  cup10: { name: 'Legende', text: 'Gewinne 10 Turniere', goal: 10, have: (r) => r.trophies.length, kind: 'medium' },
  // Der Schlüssel stammt aus der Zeit, als die Schwellen niedriger waren, ebenso play50 und play250
  win10: { name: 'Siegertyp', text: 'Gewinne 100 Matches', goal: 100, have: (r) => r.s.matches.hit },
  win500: { name: 'Seriensieger', text: 'Gewinne 500 Matches', goal: 500, have: (r) => r.s.matches.hit, kind: 'medium' },
  win1000: { name: 'Dominator', text: 'Gewinne 1000 Matches', goal: 1000, have: (r) => r.s.matches.hit, kind: 'hard' },
  win2500: { name: 'Endgegner', text: 'Gewinne 2500 Matches', goal: 2500, have: (r) => r.s.matches.hit, kind: 'hard' },
  play50: { name: 'Stammspieler', text: 'Spiele 500 Matches', goal: 500, have: (r) => r.s.matches.of },
  play250: { name: 'Urgestein', text: 'Spiele 1000 Matches', goal: 1000, have: (r) => r.s.matches.of, kind: 'medium' },
  play5000: { name: 'Gehört zum Inventar', text: 'Spiele 5000 Matches', goal: 5000, have: (r) => r.s.matches.of, kind: 'hard' },
  play10000: { name: 'Wohnt am Oche', text: 'Spiele 10.000 Matches', goal: 10000, have: (r) => r.s.matches.of, kind: 'hard' },
  over9000: { name: 'OVER 9000!', text: 'Wirf über 9000 Darts', goal: 9001, have: (r) => r.s.darts },
  streak5: { name: 'Unaufhaltsam', text: 'Gewinne 5 Matches in Folge', goal: 5, have: (r) => r.streak },
  modes: { name: 'Allrounder', text: 'Gewinne in jedem der 5 Spielmodi', goal: 5, have: (r) => r.modes.size },
  max1: { name: 'Maximum', text: 'Wirf eine 180', goal: 1, have: (r) => r.s.named['180!'] ?? 0 },
  max10: { name: '180-Maschine', text: 'Wirf 10-mal die 180', goal: 10, have: (r) => r.s.named['180!'] ?? 0, kind: 'medium' },
  max100: { name: 'Maximalist', text: 'Wirf 100-mal die 180', goal: 100, have: (r) => r.s.named['180!'] ?? 0, kind: 'hard' },
  avg60: { name: 'Scharfschütze', text: 'Spiele ein X01-Match mit 60 Average', goal: 60, have: (r) => Math.floor(r.s.bestMatch?.value ?? 0), kind: 'medium' },
  out100: { name: 'Eiskalt', text: 'Checke 100 oder mehr', goal: 100, have: (r) => r.s.highestCheckout?.value ?? 0 },
  out170: { name: 'Big Fish', text: 'Checke die 170', goal: 1, have: (r) => r.s.checks['Big Fish'] ?? 0, kind: 'hard' },
  gag106: { name: '106!', text: 'Checke die 106 über D8, D25 und D20 in einer Aufnahme', goal: 1, have: (r) => r.s.gag106[3], kind: 'hard' },
  nine: { name: 'Neun-Darter', text: 'Gewinne ein 501-Leg mit 9 Darts', goal: 1, have: (r) => +((r.s.short501?.value ?? 99) <= 9), kind: 'hard' },
  six: { name: 'Sechs-Darter', text: 'Gewinne ein 301-Leg mit 6 Darts', goal: 1, have: (r) => +((r.s.short301?.value ?? 99) <= 6), kind: 'hard' },
  out160: { name: 'Hochseeangler', text: 'Checke 160 oder mehr', goal: 1, have: (r) => r.s.finishes[160], kind: 'hard' },
  quasi: { name: 'Quasi 106', text: 'Checke die 106 über D8, D25 und D20 in zwei Aufnahmen', goal: 1, have: (r) => r.s.quasi106, kind: 'medium' },
  tops: { name: 'Tops-Tops', text: 'Checke mit zwei D20 hintereinander', goal: 1, have: (r) => r.s.checks['Tops-Tops'] ?? 0 },
  tops20: { name: 'Tops-Model', text: 'Checke 20-mal mit zwei D20 hintereinander', goal: 20, have: (r) => r.s.checks['Tops-Tops'] ?? 0, kind: 'hard' },
  good: { name: 'Formstark', text: `Spiele 10 gute Matches (ab ${GOOD_FROM} Average)`, goal: 10, have: (r) => r.s.good[GOOD_FROM] },
  police: { name: 'Wachtmeister', text: 'Ruf 5-mal die Polizei', goal: 5, have: (r) => r.s.named.Polizei ?? 0 },
  error: { name: 'Systemfehler', text: 'Wirf einen ERROR 404 und einen ERROR 505', goal: 2, have: (r) => +!!r.s.named['ERROR 404'] + +!!r.s.named['ERROR 505'] },
  wrong: { name: 'Knapp daneben', text: 'Triff 25-mal das falsche Double oder Triple', goal: 25, have: (r) => sumOf(r.s.wrong) },
  littler: { name: 'Gelittlert', text: 'Schaffe einen Littler', goal: 1, have: (r) => r.s.littler.hit },
  nope: { name: 'Hat nicht gelittlert', text: 'Scheitere 5-mal am Littler', goal: 5, have: (r) => r.s.littler.of - r.s.littler.hit },
  notruf: { name: 'Leitstelle', text: 'Setze 5 Dartnotrufe ab, SUPER zählt mit', goal: 5, have: (r) => named(r, /dartnotruf/i) },
  shanghai: { name: 'Shanghai-Express', text: 'Wirf 20 Shanghais', goal: 20, have: (r) => named(r, /^(\d+er-)?Shanghai/) },
  snacks: { name: 'Snackmeister', text: 'Wirf 50 Portionen Chips, Flips oder Zwiebelringe', goal: 50, have: (r) => named(r, SNACKS) },
  snacks2: { name: 'Snackgroßmeister', text: 'Wirf 250 Portionen Chips, Flips oder Zwiebelringe', goal: 250, have: (r) => named(r, SNACKS), kind: 'medium' },
  snacks3: { name: 'Snack-Imperator', text: 'Wirf 1000 Portionen Chips, Flips oder Zwiebelringe', goal: 1000, have: (r) => named(r, SNACKS), kind: 'hard' },
  sides: { name: 'Nur was zu trinken', text: 'Bestell 10-mal nur die Beilagen', goal: 10, have: (r) => named(r, /^Nur /) },
  blank: { name: 'Luftikus', text: 'Wirf 10-mal Triple 0 beim Punkten', goal: 10, have: (r) => r.s.blank.scoring },
  over180: { name: 'Zu viel des Guten', text: 'Überwirf dich mit einer 180', goal: 1, have: (r) => r.s.overBust[180] },
  robin: { name: 'Robin Hood', text: 'Triff mit einem Dart einen anderen', goal: 1, have: (r) => r.s.specials.robin ?? 0 },
  wood: { name: 'Holzfäller', text: 'Triff 25-mal das Holz', goal: 25, have: (r) => r.s.specials.wood ?? 0 },
  oelf: { name: 'Robbenflüsterer', text: 'Wirf 11-mal ÖLF! ÖLF!', goal: 11, have: (r) => r.s.named['ÖLF! ÖLF!'] ?? 0 },
  math: { name: 'Mathe-Mann', text: 'Verrechne dich 5-mal', goal: 5, have: (r) => r.s.named['MATHE-MANN!'] ?? 0 },
  blind: { name: 'Brille vergessen', text: 'Verlies dich 3-mal beim Rest', goal: 3, have: (r) => r.s.named['Verlesen!'] ?? 0 },
  single: { name: 'Single Out', text: 'Wirf 10-mal die Single statt des Doubles zum Check', goal: 10, have: (r) => r.s.named['SINGLE OUT!!1'] ?? 0 },
  cool: { name: 'Der Souverän', text: 'Wirf 50-mal dreimal die Single 20 oder dreimal die Single 19', goal: 50, have: (r) => r.s.named['Souverän!'] ?? 0 },
  deux: { name: 'Monsieur Deux', text: 'Wirf 22-mal 20, 1, 1', goal: 22, have: (r) => r.s.named['Deuxty-deux'] ?? 0 },
  quit: { name: 'Ragequitter', text: 'Steig 5-mal aus, obwohl du als Nächstes anfangen müsstest', goal: 5, have: (r) => r.quits },
  laid: { name: 'Architekt', text: 'Leg dir 25-mal aus einem unmöglichen Rest einen Check', goal: 25, have: (r) => r.s.named['Gut gelegt!'] ?? 0 },
  tactic: { name: 'Mit System daneben', text: 'Wirf 50 taktische Nullen', goal: 50, have: (r) => r.s.tactical },
  doublein: { name: 'Mit der Tür ins Haus', text: 'Beginne 10 Legs mit einem Double', goal: 10, have: (r) => r.s.named['DOUBLE IN!'] ?? 0 },
  street: { name: 'Straßenbauamt', text: 'Bilde 10-mal eine Straße', goal: 10, have: (r) => r.s.named['Straße!'] ?? 0 },
  bull10: { name: 'Matador', text: 'Checke 10-mal mit dem Bullseye', goal: 10, have: (r) => r.s.checks['Bullseye-Finish'] ?? 0 },
  bulls: { name: 'Stierkämpfer', text: 'Checke 75, 100 oder 125 nur mit Bulls', goal: 1, have: (r) => [75, 100, 125].reduce((n, x) => n + (r.s.bulls[x] ?? 0), 0), kind: 'medium' },
  bullrow: { name: 'Die ganze Herde', text: 'Checke 50, 75, 100, 125 und 150, jede davon nur mit Bulls', goal: 5, have: (r) => Object.keys(r.s.bulls).length, kind: 'hard' },
  bull150: { name: 'El Toro', text: 'Checke die 150 mit drei Bullseyes', goal: 1, have: (r) => r.s.bulls[150] ?? 0, kind: 'hard' },
  cola: { name: 'Mit Cola, bitte', text: 'Wirf 10 Snacks mit großer Cola', goal: 10, have: (r) => named(r, /^(?!Leere).*(Chips|Flips|Zwiebelringe) Cola/) },
  cola2: { name: 'Kleiner Durst', text: 'Wirf 15 Snacks mit kleiner Cola', goal: 15, have: (r) => named(r, /(Chips|Flips|Zwiebelringe) kleine Cola/) },
  dip: { name: 'Doppel-Dipper', text: 'Wirf 10 Snacks mit extra Dip', goal: 10, have: (r) => named(r, /^(?!Nur ).*mit extra Dip/) },
  saltbae: { name: 'Salzstreuer', text: 'Wirf 15 Snacks mit einer Prise Salz', goal: 15, have: (r) => named(r, /^(?!Nur ).*mit einer Prise Salz/) },
  xxl: { name: 'XXL-Menü', text: 'Wirf 5 große Portionen', goal: 5, have: (r) => named(r, /^Große /) },
  asia: { name: 'Asia-Snack', text: 'Wirf 3 Snack-Shanghais, etwa Chips Shanghai', goal: 3, have: (r) => named(r, /^(Chips|Flips|Zwiebelringe) Shanghai/) },
  royal1: { name: 'Chips Royal', text: 'Wirf T20, T5 und T1 in einer Aufnahme', goal: 1, have: (r) => named(r, /^Chips Royal/), kind: 'medium' },
  royal2: { name: 'Flips Royal', text: 'Wirf T19, T7 und T3 in einer Aufnahme', goal: 1, have: (r) => named(r, /^Flips Royal/), kind: 'medium' },
  royal3: { name: 'Herr der Zwiebelringe', text: 'Wirf Zwiebelringe Royal: Bullseye mit T5 und T1 oder mit T7 und T3', goal: 1, have: (r) => named(r, /^Zwiebelringe Royal/), kind: 'medium' },
  // Totale und Lieblingsfelder
  points1: { name: 'Punktesammler', text: 'Wirf insgesamt 50.000 Punkte', goal: 50000, have: (r) => r.s.thrown },
  points2: { name: 'Punktehamster', text: 'Wirf insgesamt 250.000 Punkte', goal: 250000, have: (r) => r.s.thrown, kind: 'medium' },
  points3: { name: 'Punktemillionär', text: 'Wirf insgesamt 1.000.000 Punkte', goal: 1000000, have: (r) => r.s.thrown, kind: 'hard' },
  bust1: { name: 'Übers Ziel hinaus', text: 'Überwirf insgesamt 1000 Punkte', goal: 1000, have: (r) => r.s.bustPoints },
  bust2: { name: 'Fass ohne Boden', text: 'Überwirf insgesamt 10.000 Punkte', goal: 10000, have: (r) => r.s.bustPoints, kind: 'hard' },
  first50: { name: 'Nicht lang schnacken', text: 'Checke 50 Legs gleich mit dem ersten Dart auf ein Finish', goal: 50, have: (r) => r.s.tries.first.hit, kind: 'medium' },
  on20: { name: 'Tops-Liebhaber', text: 'Checke 100-mal auf D20', goal: 100, have: (r) => r.s.checkedOn.D20 ?? 0 },
  on16: { name: 'Sweet Sixteen', text: 'Checke 100-mal auf D16', goal: 100, have: (r) => r.s.checkedOn.D16 ?? 0 },
  on18: { name: 'Volljährig', text: 'Checke 18-mal auf D18', goal: 18, have: (r) => r.s.checkedOn.D18 ?? 0 },
  on15: { name: 'Viertelstunde', text: 'Checke 15-mal auf D15', goal: 15, have: (r) => r.s.checkedOn.D15 ?? 0 },
  on14: { name: 'Valentinstag', text: 'Checke 14-mal auf D14', goal: 14, have: (r) => r.s.checkedOn.D14 ?? 0 },
  on13: { name: 'Freitag, der 13.', text: 'Checke 13-mal auf D13', goal: 13, have: (r) => r.s.checkedOn.D13 ?? 0 },
  on1: { name: 'Raus aus dem Irrenhaus', text: 'Checke 11-mal auf D1, das „Madhouse“', goal: 11, have: (r) => r.s.checkedOn.D1 ?? 0 },
  onodd: { name: 'Gegen den Strom', text: 'Checke 100-mal auf Doubles abseits von 40, 32 und Bullseye, etwa D18 oder D14', goal: 100, have: (r) => DOUBLES.reduce((n, k) => (USUAL.test(k) ? n : n + (r.s.checkedOn[k] ?? 0)), 0), kind: 'medium' },
  onall: { name: 'Einmal rundherum', text: 'Checke auf jedes Double von D1 bis D20 und das Bullseye', goal: 21, have: (r) => DOUBLES.filter((k) => r.s.checkedOn[k]).length, kind: 'hard' },
  // Gewidmet, aber jeder kann sie bekommen
  frank: { name: 'FRÄNKSETÄNK', text: 'Nimm das Casino aus: zwei Aufnahmen nur in der 7 im selben Leg', goal: 1, have: (r) => r.s.named['FRÄNKSETÄNK'] ?? 0, kind: 'special' },
  fabi: { name: 'Fabi, bist du es?', text: 'Wirf 10-mal 20, 5, 19 oder 5, 20, 19 zu Beginn eines Legs', goal: 10, have: (r) => r.s.named['Fabi, bist du es?'] ?? 0, kind: 'special' },
  nils: { name: 'Taktischer NISL', text: 'Wirf 100 taktische Nullen', goal: 100, have: (r) => r.s.tactical, kind: 'special' },
  early: { name: 'Björn ist schon am checken', text: 'Wirf 25-mal die D20, bevor ein Finish möglich ist', goal: 25, have: (r) => r.s.named['Schon am checken (D20)'] ?? 0, kind: 'special' },
  lars: { name: 'Lars und die Singles', text: 'Verfehle 50 Singles zum Legen', goal: 50, have: (r) => r.s.lay.of - r.s.lay.hit, kind: 'special' },
  ditto: { name: 'DiTThO', text: 'Wirf 25-mal genau dieselben drei Darts wie in der Aufnahme davor', goal: 25, have: (r) => r.s.ditto, kind: 'special' },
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
  points: { name: 'Geworfene Punkte', steps: [10000, 100000, 500000, 1000000], have: (r) => r.s.thrown },
  zero: { name: 'Triple 0', steps: [25, 100, 500, 1000], have: (r) => r.s.blank.scoring },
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
  kind?: TitleKind;
  /** Nur bei `crown`: wer den Titel gerade hat */
  holders?: string[];
  /** Nur bei `crown`: der beste Wert, fertig zum Anzeigen */
  best?: string;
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
  const r: Career = { s: computeStats(mine, player, view), trophies, streak, modes, duels, quits: matches.filter((m) => m.done && m.quit === player).length };
  const titles = Object.entries(TITLES).map(([id, { name, text, goal, have, kind }]): Title => {
    const n = have(r);
    return { id, name, text, goal, have: Math.min(n, goal), done: n >= goal, kind };
  });
  return {
    trophies,
    career: r,
    milestones: Object.entries(MILESTONES).map(([id, { name, steps, have }]) => {
      const n = have(r);
      return { id, name, steps, have: n, stage: steps.filter((x) => n >= x).length };
    }),
    // Die besonders schweren ganz unten. Ohne sort, das hält in alten WebViews die Reihenfolge nicht
    titles: ([undefined, 'medium', 'special', 'hard'] as const).flatMap((kind) => titles.filter((t) => t.kind === kind)),
  };
}
