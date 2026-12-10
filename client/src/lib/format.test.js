import { describe, expect, it } from 'vitest';
import { formatGBP, formatGBPWhole, formatSigned, initials, penceToPounds, poundsToPence, splitGBP, toISODate } from './format';

describe('money', () => {
  it('formats pence as pounds', () => {
    expect(formatGBP(123456)).toBe('£1,234.56');
    expect(formatGBP(0)).toBe('£0.00');
    expect(formatGBPWhole(125049)).toBe('£1,250');
  });

  it('parses what people type', () => {
    expect(poundsToPence('12.5')).toBe(1250);
    expect(poundsToPence('£1,250.99')).toBe(125099);
    expect(poundsToPence(' 7 ')).toBe(700);
    expect(poundsToPence('12.345')).toBeNaN();
    expect(poundsToPence('abc')).toBeNaN();
    expect(poundsToPence('-5')).toBeNaN();
  });

  it('round-trips pounds and pence without float errors', () => {
    expect(poundsToPence('0.29')).toBe(29);
    expect(penceToPounds(29)).toBe('0.29');
  });

  it('splits the big balance figure', () => {
    expect(splitGBP(1248052)).toEqual({ whole: '£12,480', pence: '.52' });
  });

  it('signs transactions, including Finance reversals', () => {
    expect(formatSigned({ type: 'income', amount: 1000 })).toBe('+£10.00');
    expect(formatSigned({ type: 'expense', amount: 1000 })).toBe('−£10.00');
    expect(formatSigned({ type: 'expense', amount: -1000 })).toBe('+£10.00');
    expect(formatSigned({ type: 'transfer', amount: 1000 })).toBe('£10.00');
  });
});

describe('misc', () => {
  it('makes initials from words, ignoring punctuation', () => {
    expect(initials('Amara', 'Okafor')).toBe('AO');
    expect(initials('Personal', '(demo)')).toBe('PD');
    expect(initials(undefined, 'Lee')).toBe('L');
  });

  it('formats local dates for inputs', () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
