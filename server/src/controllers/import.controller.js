// CSV import (scope §8): the browser parses the file and maps columns, then sends
// rows here. Preview validates and flags duplicates without saving; commit saves.
import { DateTime } from 'luxon';
import { Account, Category, Transaction } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { checkAlerts } from '../services/alert.service.js';
import { defaultAccountId } from './transaction.controller.js';

const DATE_FORMATS = ['dd/MM/yyyy', 'd/M/yyyy', 'dd/MM/yy', 'd/M/yy', 'yyyy-MM-dd', 'dd-MM-yyyy', 'dd.MM.yyyy', 'dd MMM yyyy', 'd MMM yyyy', 'dd MMM yy', 'yyyy/MM/dd'];

function parseDate(value, zone) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  for (const f of DATE_FORMATS) {
    const dt = DateTime.fromFormat(s, f, { zone, locale: 'en-GB' });
    if (dt.isValid) return dt.startOf('day');
  }
  const iso = DateTime.fromISO(s, { zone });
  return iso.isValid ? iso.startOf('day') : null;
}

/** "£1,234.50", "-12.3", "(45.00)", "12.30 DR" → signed pence, or NaN. */
function parseAmount(value) {
  if (typeof value === 'number') return Math.round(value * 100);
  let s = String(value ?? '').trim();
  if (!s) return NaN;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/\s*DR$/i.test(s)) {
    negative = true;
    s = s.replace(/\s*DR$/i, '');
  }
  s = s.replace(/\s*CR$/i, '').replace(/[£,\s]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const pence = Math.round(parseFloat(s) * 100);
  return negative ? -pence : pence;
}

/** Validates rows; returns them with type, pence, date, category match, errors and duplicate flags. */
async function analyse(req) {
  const { rows, accountId, defaultExpenseCategoryId, defaultIncomeCategoryId } = req.body;
  const ws = req.workspace;
  const zone = ws.timezone;

  const account = accountId ? await Account.findOne({ _id: accountId, workspaceId: ws._id, archived: false }) : null;
  if (accountId && !account) throw new HttpError(400, 'Account not found in this workspace');
  const targetAccountId = account?._id ?? (await defaultAccountId(req));

  const categories = await Category.find({ workspaceId: ws._id, archived: false }).lean();
  const byName = { expense: new Map(), income: new Map() };
  for (const c of categories) byName[c.type].set(c.name.trim().toLowerCase(), c);
  const fallback = {
    expense: categories.find((c) => String(c._id) === String(defaultExpenseCategoryId)) ?? byName.expense.get('other') ?? null,
    income: categories.find((c) => String(c._id) === String(defaultIncomeCategoryId)) ?? byName.income.get('other income') ?? null,
  };

  const parsed = rows.map((row, index) => {
    const errors = [];
    const date = parseDate(row.date, zone);
    if (!date) errors.push(`Can't read the date "${row.date ?? ''}"`);
    else if (date > DateTime.now().setZone(zone).endOf('day')) errors.push('Date is in the future');
    const signed = parseAmount(row.amount);
    if (Number.isNaN(signed)) errors.push(`Can't read the amount "${row.amount ?? ''}"`);
    else if (signed === 0) errors.push('Amount is zero');
    const type = row.type === 'income' || row.type === 'expense' ? row.type : signed < 0 ? 'expense' : 'income';
    const amount = Number.isNaN(signed) ? null : Math.abs(signed);
    const wanted = String(row.category ?? '').trim().toLowerCase();
    const category = (wanted && byName[type].get(wanted)) || fallback[type];
    if (type === 'expense' && !category) errors.push('No matching expense category');
    return {
      index,
      date: date?.toJSDate() ?? null,
      description: String(row.description ?? '').trim().slice(0, 500),
      type,
      amount,
      categoryId: category?._id ?? null,
      categoryName: category?.name ?? null,
      categoryMatched: !!(wanted && byName[type].get(wanted)),
      errors,
      duplicate: false,
    };
  });

  // Duplicates: an existing transaction with the same day, type and amount.
  const dated = parsed.filter((p) => p.date);
  if (dated.length) {
    const min = new Date(Math.min(...dated.map((p) => p.date)));
    const max = new Date(Math.max(...dated.map((p) => p.date)) + 86_400_000);
    const existing = await Transaction.find({ workspaceId: ws._id, deletedAt: null, date: { $gte: min, $lt: max } }, { date: 1, type: 1, amount: 1 }).lean();
    const keys = new Set(existing.map((t) => `${t.type}|${t.amount}|${DateTime.fromJSDate(t.date, { zone }).toISODate()}`));
    for (const p of dated) p.duplicate = keys.has(`${p.type}|${p.amount}|${DateTime.fromJSDate(p.date, { zone }).toISODate()}`);
  }
  return { parsed, accountId: targetAccountId };
}

// POST /api/w/:workspaceId/import/preview
export async function previewImport(req, res) {
  const { parsed, accountId } = await analyse(req);
  res.json({
    rows: parsed,
    accountId,
    summary: {
      total: parsed.length,
      valid: parsed.filter((p) => !p.errors.length).length,
      invalid: parsed.filter((p) => p.errors.length).length,
      duplicates: parsed.filter((p) => !p.errors.length && p.duplicate).length,
      income: parsed.filter((p) => !p.errors.length && p.type === 'income').reduce((s, p) => s + p.amount, 0),
      expenses: parsed.filter((p) => !p.errors.length && p.type === 'expense').reduce((s, p) => s + p.amount, 0),
    },
  });
}

// POST /api/w/:workspaceId/import/commit   (same body + skipDuplicates)
export async function commitImport(req, res) {
  const { parsed, accountId } = await analyse(req);
  const skipDuplicates = req.body.skipDuplicates !== false;
  const toSave = parsed.filter((p) => !p.errors.length && !(skipDuplicates && p.duplicate));
  const now = new Date();
  if (toSave.length) {
    await Transaction.insertMany(
      toSave.map((p) => ({
        workspaceId: req.workspace._id,
        createdBy: req.user._id,
        type: p.type,
        amount: p.amount,
        date: p.date,
        note: p.description,
        categoryId: p.categoryId,
        accountId,
        tags: ['imported'],
        status: 'approved',
        approvedAt: now,
      })),
    );
  }
  const alertsTriggered = toSave.length ? await checkAlerts(req.workspace) : [];
  res.status(201).json({
    imported: toSave.length,
    skippedDuplicates: parsed.filter((p) => !p.errors.length && p.duplicate && skipDuplicates).length,
    invalid: parsed.filter((p) => p.errors.length).length,
    alertsTriggered,
  });
}
