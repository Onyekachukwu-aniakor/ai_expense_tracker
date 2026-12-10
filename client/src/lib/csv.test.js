import { describe, expect, it } from 'vitest';
import { guessColumns, parseCsv } from './csv';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, CRLF and a BOM', () => {
    const rows = parseCsv('﻿Date,Description,Amount\r\n01/11/2026,"Tesco, London",-45.20\r\n02/11/2026,"Say ""hi""",10\r\n');
    expect(rows).toEqual([
      ['Date', 'Description', 'Amount'],
      ['01/11/2026', 'Tesco, London', '-45.20'],
      ['02/11/2026', 'Say "hi"', '10'],
    ]);
  });

  it('detects semicolon and tab delimiters', () => {
    expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('skips empty lines', () => {
    expect(parseCsv('a,b\n\n1,2\n\n')).toHaveLength(2);
  });
});

describe('guessColumns', () => {
  it('maps common UK bank headers', () => {
    const g = guessColumns(['Transaction Date', 'Details', 'Paid out', 'Paid in', 'Category']);
    expect(g).toMatchObject({ date: 0, description: 1, moneyOut: 2, moneyIn: 3, category: 4, amount: -1 });
  });
  it('finds a single amount column', () => {
    expect(guessColumns(['Date', 'Name', 'Amount']).amount).toBe(2);
  });
});
