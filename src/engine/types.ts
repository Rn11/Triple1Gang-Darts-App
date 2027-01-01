import type { Dart } from './board';
import type { ClassId, SkillId } from './dartpg-data';

export type Mode = 'x01' | 'cricket' | 'killer' | 'atc' | 'dartpg';
export type OutMode = 'double' | 'master' | 'single';

export const MODE_NAMES: Record<Mode, string> = {
  x01: 'X01',
  cricket: 'Cricket',
  killer: 'Killer',
  atc: 'Rund um die Uhr',
  dartpg: 'DartPG',
};
export const OUT_NAMES: Record<OutMode, string> = {
  double: 'Double Out',
  master: 'Master Out',
  single: 'Single Out',
};

/** Vorgabe pro Spieler. `start` wird auf Startpunkte bzw. (Killer) Leben addiert. */
export interface Handicap {
  start?: number;
  out?: OutMode;
}

export interface Hero {
  cls: ClassId;
  skills: SkillId[];
}

export type LegOrder = 'rotate' | 'rest' | 'bull';

export interface Config {
  mode: Mode;
  start: number;
  out: OutMode;
  /** Sätze bzw. Legs, die zum Sieg nötig sind */
  sets: number;
  legs: number;
  legOrder: LegOrder;
  hole8: boolean;
  cricket: 'standard' | 'cutthroat' | 'nopoints';
  lives: number;
  /** Killer: zählen auch Single und Triple des Gegners (1 bzw. 3 Leben)? */
  killerAll: boolean;
  halfMana: boolean;
  handicaps: Record<string, Handicap>;
  heroes: Record<string, Hero>;
}

export const DEFAULT_CONFIG: Config = {
  mode: 'x01',
  start: 501,
  out: 'double',
  sets: 1,
  legs: 2,
  legOrder: 'rotate',
  hole8: true,
  cricket: 'standard',
  lives: 3,
  killerAll: false,
  halfMana: false,
  handicaps: {},
  heroes: {},
};

/** DartPG: Fähigkeit ansagen, Dart wiederholen, Aufnahme beenden. */
export interface Cast {
  cast: SkillId | 'fury';
  /** Hindsight: wirkt rückwirkend auf den letzten Dart bzw. die laufende Runde */
  late?: 1;
  v?: number;
}
export type RedoVia = 'fortitude' | 'convergence' | 'chronoshift' | 'temporal' | 'second';
export interface Redo {
  redo: RedoVia;
}
export interface End {
  end: 1;
}
export type Action = Dart | Cast | Redo | End;
export const isDart = (a: Action): a is Dart => 's' in a;

export interface Turn {
  p: string;
  a: Action[];
}

export interface Leg {
  order: string[];
  turns: Turn[];
  /** Killer: zugeloste Zahlen */
  numbers?: Record<string, number>;
  /** Ergebnisse des Ausbullens vor diesem Leg, je Gruppe der nächste am Bull zuerst */
  bulls?: string[][];
  /** Dasselbe in Matches bis 0.11.0, dort gab es höchstens eine Gruppe */
  bull?: string[];
}

/** Gespeichert werden nur die Eingaben. Stand, Sieger und Statistik werden immer daraus berechnet. */
export interface Match {
  id: string;
  at: number;
  /** Zeitpunkt der letzten Eingabe */
  last?: number;
  /** Zeitpunkt des Endes, gesetzt sobald der Sieger bestätigt ist */
  done?: number;
  players: string[];
  cfg: Config;
  legs: Leg[];
  tour?: { id: string; game: string };
  /** Kennung des Geräts, auf dem es gespielt wurde, solange der Admin es noch nicht geprüft hat. Es gibt dann ein Hauptgerät, und das war es nicht. */
  wait?: string;
  /** Ragequit: Wer dieses Match angefangen hätte, aber nach dem vorigen ausgestiegen ist */
  quit?: string;
}

/** Berechnetes Ergebnis einer Aufnahme. */
export interface TurnView {
  p: string;
  darts: Dart[];
  /** Restpunktzahl vor jedem Dart (X01) */
  rests: number[];
  before: number;
  after: number;
  scored: number;
  bust: boolean;
  won: boolean;
  open: boolean;
  notes: string[];
}

export interface LegView {
  /** Rest, Cricket-Punkte, Leben, nächste Zahl oder SP */
  score: Record<string, number>;
  marks: Record<string, Record<number, number>>;
  killer: Record<string, boolean>;
  numbers: Record<string, number>;
  mana: Record<string, number>;
  turns: TurnView[];
  current: string;
  winner?: string;
}
