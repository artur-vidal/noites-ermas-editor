import { describe, expect, it } from 'vitest';
import { easeOutCubic, rollValue } from './easing';

describe('easeOutCubic', () => {
  it('starts at 0, ends at 1 and clamps outside', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });
  it('moves fast first (past halfway at t = 0.5)', () => {
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});

describe('rollValue', () => {
  it('lands exactly on the target at the end', () => {
    expect(rollValue(10, 3, 240, 240)).toBe(3);
    expect(rollValue(10, 3, 999, 240)).toBe(3);
  });
  it('rounds when both ends are integers', () => {
    expect(Number.isInteger(rollValue(0, 37, 100, 240))).toBe(true);
  });
  it('counts down as well as up', () => {
    const mid = rollValue(40, 10, 120, 240);
    expect(mid).toBeLessThan(40);
    expect(mid).toBeGreaterThan(10);
  });
  it('jumps when the duration is zero', () => {
    expect(rollValue(1, 9, 0, 0)).toBe(9);
  });
});
