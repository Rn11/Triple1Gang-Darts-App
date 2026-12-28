import { describe, expect, it } from 'vitest';
import { judge, type Quality } from '../src/engine/quality';

const run = (q: Quality, fps: number[]) => {
  const rate = judge(q);
  fps.forEach((f) => rate(f));
  return q.level;
};
const times = (n: number, fps: number) => Array<number>(n).fill(fps);

describe('Effektstufe nach Bildrate', () => {
  it('bleibt bei einem einzelnen Ruckler und zwischen den Schwellen', () => {
    expect(run({ level: 2, need: 15 }, [60, 60, 12, 60, 60])).toBe(2);
    expect(run({ level: 2, need: 15 }, times(100, 40))).toBe(2);
    expect(run({ level: 1, need: 15 }, times(100, 40))).toBe(1);
  });
  it('sinkt, wenn es zu lange oder zu oft ruckelt, aber nie unter 0', () => {
    expect(run({ level: 2, need: 15 }, [20, 20])).toBe(1);
    expect(run({ level: 2, need: 15 }, [20, 60, 20, 60, 20, 60, 20])).toBe(1);
    expect(run({ level: 2, need: 15 }, times(20, 10))).toBe(0);
  });
  it('steigt nach langer flüssiger Zeit und wartet nach jedem Absenken länger', () => {
    expect(run({ level: 1, need: 15 }, times(14, 60))).toBe(1);
    expect(run({ level: 1, need: 15 }, times(15, 60))).toBe(2);
    expect(run({ level: 1, need: 15 }, [...times(14, 60), 40, ...times(14, 60)])).toBe(1);
    const q: Quality = { level: 2, need: 15 };
    expect(run(q, [20, 20, ...times(29, 60)])).toBe(1);
    expect(q.need).toBe(30);
  });
});
