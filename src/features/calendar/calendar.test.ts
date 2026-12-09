import { describe, expect, it } from 'vitest';
import {
  addDays,
  blockOf,
  longDate,
  monthGrid,
  nextPeriod,
  shiftMonth,
  shortDate,
  toIso,
  weekday,
} from './calendar';

describe('dates', () => {
  it('builds and moves ISO dates across months and years', () => {
    expect(toIso(2026, 4, 10)).toBe('2026-04-10');
    expect(addDays('2026-04-30', 1)).toBe('2026-05-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftMonth(2026, 12, 1)).toEqual({ y: 2027, m: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ y: 2025, m: 12 });
  });

  it('weekdays and labels', () => {
    expect(weekday('2026-04-10')).toBe(5); // Friday
    expect(longDate('2026-04-10')).toBe('sexta, 10 de abril de 2026');
    expect(shortDate('2026-04-10')).toBe('Sex, 10/04');
  });

  it('month grid: Sunday first, padded weeks', () => {
    const g = monthGrid(2026, 4); // April 2026 starts on a Wednesday
    expect(g[0]).toEqual([
      null,
      null,
      null,
      '2026-04-01',
      '2026-04-02',
      '2026-04-03',
      '2026-04-04',
    ]);
    expect(g.flat().filter(Boolean)).toHaveLength(30);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
});

describe('periods', () => {
  it('advance through the day, then to the next day', () => {
    expect(nextPeriod('2026-04-10', 'tarde')).toEqual({
      hoje: '2026-04-10',
      periodo: 'apos_escola',
    });
    expect(nextPeriod('2026-04-10', 'noite')).toEqual({ hoje: '2026-04-11', periodo: 'madrugada' });
  });
});

describe('note blocks', () => {
  it('Almoço and Após a Escola belong to the afternoon', () => {
    expect(blockOf('almoco')).toBe('tarde');
    expect(blockOf('apos_escola')).toBe('tarde');
    expect(blockOf('madrugada')).toBe('madrugada');
    expect(blockOf('noite')).toBe('noite');
  });
});
