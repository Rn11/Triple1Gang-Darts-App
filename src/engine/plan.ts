/** Freie Tage einer Person, gelten für alle Turniere */
export interface FreeDays {
  id: string;
  players: string[];
  /** Als JJJJ-MM-TT in Ortszeit */
  days: string[];
}
/** Termin für ein Turniermatch. Gilt nur, solange die Paarung noch stimmt. */
export interface Fixture {
  id: string;
  tour: string;
  game: string;
  players: string[];
  at: number;
  /** Wer den Termin vorgeschlagen hat */
  by: string;
  /** Der Gegner hat zugesagt */
  ok: boolean;
}
export type Plan = FreeDays | Fixture;

export const isPlan = (x: Plan): boolean =>
  Array.isArray(x.players) && ('days' in x ? Array.isArray(x.days) : typeof x.at === 'number' && typeof x.game === 'string');

const two = (n: number) => String(n).padStart(2, '0');
export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
export const dayStart = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
};

/** Tage eines Monats mit Lücken davor, damit die Woche montags beginnt. `month` ab 0 */
export function monthDays(year: number, month: number): (string | undefined)[] {
  const gap = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array<undefined>(gap).fill(undefined), ...Array.from({ length: count }, (_, i) => dayKey(new Date(year, month, i + 1).getTime()))];
}

export const freeDays = (plans: Plan[], player: string): string[] =>
  plans.flatMap((p) => ('days' in p && p.players[0] === player ? p.days : []));

/** Kommende Tage, an denen alle Genannten frei haben und gespielt werden darf */
export function sharedDays(plans: Plan[], players: string[], allowed: string[] | undefined, today: string): string[] {
  const [first, ...rest] = players.map((p) => new Set(freeDays(plans, p)));
  return [...first].filter((d) => d >= today && rest.every((s) => s.has(d)) && (!allowed?.length || allowed.includes(d))).sort();
}

export const fixtureOf = (plans: Plan[], tour: string, game: string, a: string, b: string) =>
  plans.find((p): p is Fixture => 'game' in p && p.tour === tour && p.game === game && p.players.includes(a) && p.players.includes(b));

export interface CalendarEvent {
  id: string;
  title: string;
  /** Beginn, bei ganztägigen Terminen der Tagesanfang */
  at: number;
  allDay?: boolean;
}
export const HOUR = 3_600_000;

/** Kalenderdatei nach RFC 5545. Die feste UID verhindert Doppelte, wenn ein Termin noch einmal hinzugefügt wird. */
export function ics(e: CalendarEvent, now = Date.now()): string {
  const utc = (t: number) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
  const date = (t: number) => dayKey(t).replace(/-/g, '');
  const next = new Date(e.at);
  next.setDate(next.getDate() + 1);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Triple 1 Gang//Darts App//DE', 'BEGIN:VEVENT',
    `UID:${e.id}@triple1gang`, `DTSTAMP:${utc(now)}`,
    ...(e.allDay ? [`DTSTART;VALUE=DATE:${date(e.at)}`, `DTEND;VALUE=DATE:${date(next.getTime())}`] : [`DTSTART:${utc(e.at)}`, `DTEND:${utc(e.at + HOUR)}`]),
    `SUMMARY:${e.title.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ')}`,
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
