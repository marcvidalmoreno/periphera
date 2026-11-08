import { describe, expect, it } from 'vitest';
import { daysBetween, formatDate, parseDate } from '../src/utils/date';

describe('date utils', () => {
  it('formats an ISO date', () => {
    expect(formatDate('2026-11-08')).toBe('8 Nov 2026');
  });

  it('parses a yyyy-mm-dd string as a local date', () => {
    expect(parseDate('2026-11-08').getDate()).toBe(8);
  });

  it('counts whole days between two dates', () => {
    expect(daysBetween('2026-11-01', '2026-11-08')).toBe(7);
  });
});
