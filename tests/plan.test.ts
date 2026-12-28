import { describe, expect, it } from 'vitest';
import { dayKey, dayStart, fixtureOf, ics, monthDays, sharedDays, type Plan } from '../src/engine/plan';

const plans: Plan[] = [
  { id: 'free-a', players: ['a'], days: ['2026-12-20', '2026-12-30', '2027-01-02', '2027-01-05'] },
  { id: 'free-b', players: ['b'], days: ['2026-12-20', '2027-01-05', '2027-01-02'] },
  { id: 'free-x', players: ['b'], days: ['2026-12-30'] }, // aus einem zusammengeführten Profil
  { id: 't-w1-0', tour: 't', game: 'w1-0', players: ['a', 'b'], at: 5, by: 'a', ok: false },
];

describe('Terminplaner', () => {
  it('findet gemeinsame freie Tage, nur kommende und nur Spieltage', () => {
    expect(sharedDays(plans, ['a', 'b'], undefined, '2026-12-28')).toEqual(['2026-12-30', '2027-01-02', '2027-01-05']);
    expect(sharedDays(plans, ['a', 'b'], [], '2026-12-28')).toHaveLength(3);
    expect(sharedDays(plans, ['a', 'b'], ['2027-01-02', '2027-01-03'], '2026-12-28')).toEqual(['2027-01-02']);
    expect(sharedDays(plans, ['a', 'c'], undefined, '2026-12-28')).toEqual([]);
  });
  it('gibt einen Termin nur für dieselbe Paarung zurück', () => {
    expect(fixtureOf(plans, 't', 'w1-0', 'b', 'a')?.at).toBe(5);
    expect(fixtureOf(plans, 't', 'w1-0', 'a', 'c')).toBeUndefined();
  });
  it('baut Monate ab Montag', () => {
    const jan = monthDays(2027, 0); // 1. Januar 2027 ist ein Freitag
    expect(jan.slice(0, 5)).toEqual([undefined, undefined, undefined, undefined, '2027-01-01']);
    expect(jan).toHaveLength(35);
    expect(monthDays(2028, 1).pop()).toBe('2028-02-29');
    expect(dayKey(dayStart('2027-03-28'))).toBe('2027-03-28');
  });
  it('schreibt Kalenderdateien', () => {
    const all = ics({ id: 'x', title: 'Darts: Liga, Runde 1', at: dayStart('2026-12-31'), allDay: true }, 0);
    expect(all).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n');
    expect(all).toContain('SUMMARY:Darts: Liga\\, Runde 1\r\n');
    expect(ics({ id: 'x', title: 'y', at: Date.UTC(2027, 0, 2, 18) }, 0)).toContain('DTSTART:20270102T180000Z\r\nDTEND:20270102T190000Z\r\n');
  });
});
