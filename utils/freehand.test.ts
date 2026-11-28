import { describe, it, expect } from 'vitest';
import { chaikin, strokeWidths } from './freehand';

const zigzag = [
  { x: 0, y: 0 },
  { x: 10, y: 10 },
  { x: 20, y: 0 },
  { x: 30, y: 10 },
];

describe('chaikin', () => {
  it('keeps both endpoints so the stroke starts and ends where the hand did', () => {
    const out = chaikin(zigzag, 2);
    expect(out[0]).toEqual(zigzag[0]);
    expect(out[out.length - 1]).toEqual(zigzag[zigzag.length - 1]);
  });

  it('adds points and cuts the sharp corners', () => {
    const out = chaikin(zigzag, 1);
    expect(out.length).toBeGreaterThan(zigzag.length);
    expect(out.some((p) => p.x === 10 && p.y === 10)).toBe(false);
  });

  it('returns short paths unchanged', () => {
    expect(chaikin([{ x: 1, y: 1 }, { x: 2, y: 2 }], 3)).toEqual([{ x: 1, y: 1 }, { x: 2, y: 2 }]);
  });
});

describe('strokeWidths', () => {
  const line = Array.from({ length: 20 }, (_, i) => ({ x: i * 4, y: 0 }));

  it('tapers the first and last points', () => {
    const w = strokeWidths(line, 3);
    expect(w[0]).toBeLessThan(w[10]);
    expect(w[w.length - 1]).toBeLessThan(w[10]);
  });

  it('draws fast segments thinner than slow ones', () => {
    const slow = strokeWidths(Array.from({ length: 20 }, (_, i) => ({ x: i * 2, y: 0 })), 3)[10];
    const fast = strokeWidths(Array.from({ length: 20 }, (_, i) => ({ x: i * 30, y: 0 })), 3)[10];
    expect(fast).toBeLessThan(slow);
  });

  it('stays within sensible bounds of the base width', () => {
    strokeWidths(line, 3).forEach((w) => {
      expect(w).toBeGreaterThanOrEqual(3 * 0.35);
      expect(w).toBeLessThanOrEqual(3 * 1.3);
    });
  });
});
