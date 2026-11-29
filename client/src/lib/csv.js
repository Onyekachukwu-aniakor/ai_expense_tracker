/**
 * Small CSV parser for bank statements: quoted fields, "" escapes, CRLF, a
 * UTF-8 BOM, and comma / semicolon / tab delimiters (detected from line 1).
 * Returns an array of rows (arrays of strings), skipping empty lines.
 */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.slice(0, src.search(/\r?\n|$/));
  const delimiter = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows.map((r) => r.map((f) => f.trim()));
}

const GUESS = {
  date: [/^date$/i, /transaction date/i, /posted/i, /date/i],
  description: [/description/i, /details/i, /narrative/i, /merchant/i, /payee/i, /memo/i, /reference/i, /name/i],
  amount: [/^amount$/i, /amount/i, /value/i],
  moneyOut: [/paid out/i, /money out/i, /debit/i, /withdrawal/i, /^out$/i, /spent/i],
  moneyIn: [/paid in/i, /money in/i, /credit/i, /deposit/i, /^in$/i, /received/i],
  category: [/category/i, /type/i],
};

/** Best-guess column index for each field from the header row (-1 when not found). */
export function guessColumns(header) {
  const used = new Set();
  const out = {};
  for (const [key, patterns] of Object.entries(GUESS)) {
    out[key] = -1;
    for (const re of patterns) {
      const i = header.findIndex((h, idx) => !used.has(idx) && re.test(h));
      if (i !== -1) {
        out[key] = i;
        used.add(i);
        break;
      }
    }
  }
  return out;
}
