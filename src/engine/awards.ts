import { replay, type MatchView } from './match';
import { computeStats, type Stats } from './stats';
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
}

interface TitleDef {
  name: string;
  text: string;
  goal: number;
  have: (r: Career) => number;
}
const named = (r: Career, re: RegExp) => Object.entries(r.s.named).reduce((n, [k, c]) => (re.test(k) ? n + c : n), 0);

/** Die Schlüssel stehen in den Profilen und dürfen sich nicht ändern. */
export const TITLES: Record<string, TitleDef> = {
  gang: { name: 'Ehrenmitglied der Gang', text: 'Wirf 111-mal die Triple 1', goal: 111, have: (r) => r.s.fields[1]?.[2] ?? 0 },
  cup1: { name: 'Turniersieger', text: 'Gewinne ein Turnier', goal: 1, have: (r) => r.trophies.length },
  cup3: { name: 'Pokalsammler', text: 'Gewinne 3 Turniere', goal: 3, have: (r) => r.trophies.length },
  cup10: { name: 'Legende', text: 'Gewinne 10 Turniere', goal: 10, have: (r) => r.trophies.length },
  win10: { name: 'Siegertyp', text: 'Gewinne 10 Matches', goal: 10, have: (r) => r.s.matches.hit },
  play50: { name: 'Stammspieler', text: 'Spiele 50 Matches', goal: 50, have: (r) => r.s.matches.of },
  play250: { name: 'Urgestein', text: 'Spiele 250 Matches', goal: 250, have: (r) => r.s.matches.of },
  streak5: { name: 'Unaufhaltsam', text: 'Gewinne 5 Matches in Folge', goal: 5, have: (r) => r.streak },
  modes: { name: 'Allrounder', text: 'Gewinne in jedem der 5 Spielmodi', goal: 5, have: (r) => r.modes.size },
  max1: { name: 'Maximum', text: 'Wirf eine 180', goal: 1, have: (r) => r.s.named['180!'] ?? 0 },
  max10: { name: '180-Maschine', text: 'Wirf 10-mal die 180', goal: 10, have: (r) => r.s.named['180!'] ?? 0 },
  avg60: { name: 'Scharfschütze', text: 'Spiele ein X01-Match mit 60 Average', goal: 60, have: (r) => Math.floor(r.s.bestMatch?.value ?? 0) },
  out100: { name: 'Eiskalt', text: 'Checke 100 oder mehr', goal: 100, have: (r) => r.s.highestCheckout?.value ?? 0 },
  out170: { name: 'Big Fish', text: 'Checke die 170', goal: 1, have: (r) => r.s.named['Big Fish'] ?? 0 },
  littler: { name: 'Gelittlert', text: 'Schaffe einen Littler', goal: 1, have: (r) => r.s.littler.hit },
  nope: { name: 'Hat nicht gelittlert', text: 'Scheitere 5-mal am Littler', goal: 5, have: (r) => r.s.littler.of - r.s.littler.hit },
  notruf: { name: 'Leitstelle', text: 'Setze 5 Dartnotrufe ab, SUPER zählt mit', goal: 5, have: (r) => named(r, /dartnotruf/i) },
  shanghai: { name: 'Shanghai-Express', text: 'Wirf 3 Shanghais', goal: 3, have: (r) => named(r, /^(\d+er-)?Shanghai/) },
  snacks: { name: 'Snackmeister', text: 'Wirf 50 Portionen Chips, Flips oder Zwiebelringe', goal: 50, have: (r) => named(r, /^(?!Leere).*(Chips|Flips|Zwiebelringe)/) },
  blank: { name: 'Luftikus', text: 'Wirf 10-mal Triple 0', goal: 10, have: (r) => r.s.blank.scoring + r.s.blank.finish },
  over180: { name: 'Zu viel des Guten', text: 'Überwirf dich mit einer 180', goal: 1, have: (r) => r.s.overBust[180] },
  robin: { name: 'Robin Hood', text: 'Triff mit einem Dart einen anderen', goal: 1, have: (r) => r.s.specials.robin ?? 0 },
  wood: { name: 'Holzfäller', text: 'Triff 25-mal das Holz', goal: 25, have: (r) => r.s.specials.wood ?? 0 },
};

export interface Title {
  id: string;
  name: string;
  text: string;
  have: number;
  goal: number;
  done: boolean;
}
export interface Awards {
  trophies: Tournament[];
  titles: Title[];
}

export function awards(player: string, matches: Match[], tours: Tournament[], results: (t: Tournament) => Lookup, view: (m: Match) => MatchView = replay, winner = (m: Match) => view(m).winner): Awards {
  const mine = matches.filter((m) => m.done && m.players.includes(player)).sort((a, b) => a.done! - b.done!);
  const modes = new Set<Mode>();
  let streak = 0;
  let run = 0;
  for (const m of mine) {
    if (m.players.length < 2) continue; // allein gewinnt jeder
    const won = winner(m) === player;
    run = won ? run + 1 : 0;
    streak = Math.max(streak, run);
    if (won) modes.add(m.cfg.mode);
  }
  const trophies = tours.filter((t) => t.players.includes(player) && buildTournament(t, results(t)).champion === player).sort((a, b) => b.at - a.at);
  const r: Career = { s: computeStats(mine, player, view), trophies, streak, modes };
  return {
    trophies,
    titles: Object.entries(TITLES).map(([id, { name, text, goal, have }]) => {
      const n = have(r);
      return { id, name, text, goal, have: Math.min(n, goal), done: n >= goal };
    }),
  };
}
