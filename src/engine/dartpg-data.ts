export type Kind = 'setup' | 'single' | 'post';
export type SkillId =
  | 'blast' | 'doubletime' | 'malevolence' | 'allin' | 'chronoshift' | 'distortion' | 'chosen'
  | 'one' | 'ricochet' | 'second' | 'overdrive' | 'curse' | 'foresight';
export type ClassId =
  | 'warrior' | 'paladin' | 'berserker' | 'warden' | 'marksman' | 'mage' | 'vampire'
  | 'necromancer' | 'chronoshifter' | 'rogue' | 'trickster' | 'monk';

export interface HeroClass {
  name: string;
  sp: number;
  maxMp: number;
  mpr: number;
  passive: string;
  text: string;
}

export const CLASSES: Record<ClassId, HeroClass> = {
  warrior: { name: 'Warrior', sp: 1000, maxMp: 12, mpr: 2, passive: 'Fortitude', text: '1 Bounce Out pro Runde darf wiederholt werden.' },
  paladin: { name: 'Paladin', sp: 1300, maxMp: 14, mpr: 3, passive: 'Aegis', text: 'Immun gegen alle Effekte, die die eigenen SP erhöhen würden.' },
  berserker: { name: 'Berserker', sp: 1350, maxMp: 10, mpr: 3, passive: 'Fury', text: '1x pro Runde ein Feld ansagen: Treffer zählt doppelt, jedes andere Feld 0.' },
  warden: { name: 'Warden', sp: 950, maxMp: 12, mpr: 2, passive: 'Convergence', text: 'Ein überworfener Dart darf 1x pro Runde erneut geworfen werden.' },
  marksman: { name: 'Marksman', sp: 1250, maxMp: 14, mpr: 3, passive: 'Focus', text: 'Dart 3 zählt doppelt, wenn Dart 1 und 2 im selben Feld stecken.' },
  mage: { name: 'Mage', sp: 1200, maxMp: 20, mpr: 4, passive: 'Clarity', text: 'Jedes Triple regeneriert 1 MP.' },
  vampire: { name: 'Vampire', sp: 1150, maxMp: 15, mpr: 3, passive: 'Drain', text: '10 % der Rundenpunkte werden den SP aller Gegner hinzugefügt.' },
  necromancer: { name: 'Necromancer', sp: 1150, maxMp: 14, mpr: 3, passive: 'Balance of Life and Death', text: 'Alle 3 Darts schwarz/rot: Gegner +10 SP. Alle 3 weiß/grün: selbst -20 SP.' },
  chronoshifter: { name: 'Chronoshifter', sp: 1250, maxMp: 18, mpr: 4, passive: 'Temporal Focus', text: '1 Dart pro Runde darf für 5 MP erneut geworfen werden.' },
  rogue: { name: 'Rogue', sp: 1150, maxMp: 15, mpr: 3, passive: 'Hindsight', text: '1x pro Runde darf eine Fähigkeit nachträglich aktiviert werden.' },
  trickster: { name: 'Trickster', sp: 1200, maxMp: 16, mpr: 3, passive: 'Misfire', text: 'Überworfene Punkte gehen auf die SP des führenden Gegners.' },
  monk: { name: 'Monk', sp: 1100, maxMp: 13, mpr: 3, passive: 'Tranquility', text: 'Darf auch Single Out checken. Alle 3 Darts Singles: +1 MP.' },
};

export interface Skill {
  name: string;
  mp: number;
  kind: Kind;
  text: string;
  classes: ClassId[];
  /** Fragt beim Aktivieren nach einem Feld, einer Punktzahl oder einer Änderung */
  ask?: 'field' | 'total' | 'delta';
}

export const SKILLS: Record<SkillId, Skill> = {
  blast: { name: 'Blast', mp: 8, kind: 'single', text: 'Jedes angrenzende Feld wird mitgetroffen, alle zählen als Single. Bull zählt immer 75.', classes: ['berserker', 'paladin', 'vampire', 'mage'] },
  doubletime: { name: 'Double Time', mp: 7, kind: 'single', text: 'Der Multiplikator des Darts wird verdoppelt.', classes: ['mage', 'trickster', 'marksman', 'chronoshifter'] },
  malevolence: { name: 'Malevolence', mp: 5, kind: 'setup', text: 'Wirfst du die höchste Punktzahl der Runde, erhalten alle Gegner +20 SP.', classes: ['necromancer', 'vampire', 'berserker', 'warden'] },
  allin: { name: 'All in', mp: 5, kind: 'single', text: 'Das angesagte Feld zählt dreifach, jedes andere 0.', classes: ['rogue', 'marksman', 'berserker', 'trickster'], ask: 'field' },
  chronoshift: { name: 'Chronoshift', mp: 5, kind: 'single', text: 'Der nächste Dart darf bei einem Fehler wiederholt werden.', classes: ['chronoshifter', 'mage', 'monk', 'trickster'] },
  distortion: { name: 'Distortion', mp: 5, kind: 'setup', text: 'Eigene Punktzahl vor dem Wurf um 1 bis 5 verändern.', classes: ['warden', 'chronoshifter', 'monk', 'paladin'], ask: 'delta' },
  chosen: { name: 'Chosen', mp: 6, kind: 'setup', text: 'Der beste Dart zählt dreifach, die anderen beiden 0.', classes: ['rogue', 'berserker', 'paladin', 'marksman'] },
  one: { name: 'One', mp: 3, kind: 'setup', text: 'Du wirfst nur einen Dart, der dreifach zählt.', classes: ['monk', 'trickster', 'rogue', 'chronoshifter'] },
  ricochet: { name: 'Ricochet', mp: 4, kind: 'setup', text: 'Der schlechteste Dart springt auf das höhere Nachbar-Single.', classes: ['marksman', 'trickster', 'warden', 'rogue'] },
  second: { name: 'Second Chance', mp: 4, kind: 'post', text: 'Der letzte Dart wird negiert und erneut geworfen.', classes: ['warrior', 'paladin', 'necromancer', 'chronoshifter'] },
  overdrive: { name: 'Overdrive', mp: 4, kind: 'setup', text: 'Der beste Dart der Runde zählt doppelt.', classes: ['berserker', 'rogue', 'vampire', 'marksman'] },
  curse: { name: 'Curse', mp: 6, kind: 'single', text: 'Das getroffene Feld ist einen Durchgang lang verflucht: Treffer erhöhen dort die SP der Gegner.', classes: ['necromancer', 'vampire', 'trickster', 'warden'] },
  foresight: { name: 'Foresight', mp: 4, kind: 'setup', text: 'Zielpunktzahl ab 21 ansagen. Genau erreicht nach Dart 1 oder 2 gibt es einen vierten Dart.', classes: ['monk', 'mage', 'chronoshifter', 'marksman'], ask: 'total' },
};

export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];
export const skillsOf = (c: ClassId) => SKILL_IDS.filter((s) => SKILLS[s].classes.includes(c));
