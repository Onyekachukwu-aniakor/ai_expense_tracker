import { DateTime } from 'luxon';
import { Approval, Budget, Transaction } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { seesEverything } from '../middleware/workspace.js';
import { countedFilter } from '../services/balance.service.js';
import { withProgress } from '../services/budget.service.js';
import { bucketKey, bucketKeys, periodRange } from '../utils/period.js';
import { buildListFilter, POPULATE } from './transaction.controller.js';
import { reimbursementData } from './reimbursement.controller.js';

async function totals(match) {
  const rows = await Transaction.aggregate([
    { $match: { ...match, type: { $in: ['income', 'expense'] } } },
    { $group: { _id: '$type', total: { $sum: '$amount' }, count: { $sum: 1 } } },
  ]);
  const income = rows.find((r) => r._id === 'income')?.total ?? 0;
  const expenses = rows.find((r) => r._id === 'expense')?.total ?? 0;
  const count = rows.reduce((s, r) => s + r.count, 0);
  return { income, expenses, net: income - expenses, savingsRate: income > 0 ? Math.round(((income - expenses) / income) * 1000) / 10 : null, count };
}

async function groupExpenses(match, field, from) {
  return Transaction.aggregate([
    { $match: { ...match, type: 'expense' } },
    { $group: { _id: `$${field}`, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    { $lookup: { from, localField: '_id', foreignField: '_id', as: 'ref' } },
    { $unwind: { path: '$ref', preserveNullAndEmptyArrays: true } },
    { $sort: { total: -1 } },
  ]);
}

// GET /api/w/:workspaceId/reports/summary?period=monthly|yearly&ref=2026-11-15
// Role-filtered: Members get their own spending only (no income).
export async function summary(req, res) {
  const ws = req.workspace;
  const zone = ws.timezone;
  const full = seesEverything(req);
  const { period, ref } = req.valid.query;
  const refDate = ref ? DateTime.fromISO(DateTime.fromJSDate(ref, { zone: 'utc' }).toISODate(), { zone }).toJSDate() : new Date();
  const { start, end } = periodRange(period, ws, refDate);
  const prev = periodRange(period, ws, DateTime.fromJSDate(start).minus({ days: 1 }).toJSDate());

  const base = countedFilter(ws._id);
  if (!full) base.createdBy = req.user._id;
  const inRange = { ...base, date: { $gte: start, $lt: end } };
  const inPrev = { ...base, date: { $gte: prev.start, $lt: prev.end } };

  const [current, previous, catNow, catPrev, ccNow] = await Promise.all([
    totals(inRange),
    totals(inPrev),
    groupExpenses(inRange, 'categoryId', 'categories'),
    groupExpenses(inPrev, 'categoryId', 'categories'),
    ws.type === 'company' ? groupExpenses(inRange, 'costCentreId', 'costcentres') : [],
  ]);

  const prevByCat = new Map(catPrev.map((r) => [String(r._id), r.total]));
  const byCategory = catNow.map((r) => {
    const before = prevByCat.get(String(r._id)) ?? 0;
    return {
      categoryId: r._id,
      name: r.ref?.name ?? 'Uncategorised',
      color: r.ref?.color ?? '#94a3b8',
      total: r.total,
      count: r.count,
      previous: before,
      changePercent: before ? Math.round(((r.total - before) / before) * 100) : null,
      share: current.expenses ? Math.round((r.total / current.expenses) * 1000) / 10 : 0,
    };
  });
  // Categories spent on last period but not this one.
  for (const r of catPrev) {
    if (!catNow.some((c) => String(c._id) === String(r._id))) {
      byCategory.push({ categoryId: r._id, name: r.ref?.name ?? 'Uncategorised', color: r.ref?.color ?? '#94a3b8', total: 0, count: 0, previous: r.total, changePercent: -100, share: 0 });
    }
  }

  const granularity = period === 'yearly' ? 'month' : 'day';
  const seriesTx = await Transaction.find({ ...inRange, type: { $in: ['income', 'expense'] } }, { type: 1, amount: 1, date: 1 }).lean();
  const series = new Map(bucketKeys(start, end, granularity, zone).map((k) => [k, { key: k, income: 0, expenses: 0 }]));
  for (const t of seriesTx) {
    const row = series.get(bucketKey(t.date, granularity, zone));
    if (row) row[t.type === 'income' ? 'income' : 'expenses'] += t.amount;
  }

  // Budget performance at the report date.
  const budgetFilter = full ? {} : { costCentreId: req.membership.defaultCostCentreId ?? { $exists: false } };
  const budgetDocs = await Budget.find({ workspaceId: ws._id, ...budgetFilter });
  const budgets = await Promise.all(budgetDocs.map((b) => withProgress(b, ws, refDate < end ? refDate : new Date(end.getTime() - 1))));

  const topExpenses = await Transaction.find({ ...inRange, type: 'expense' }).sort({ amount: -1 }).limit(5).populate(POPULATE);

  const now = new Date();
  const daysElapsed = Math.max(1, Math.ceil((Math.min(now, end) - start) / 86_400_000));

  res.json({
    period,
    range: { from: start, to: end, previousFrom: prev.start, previousTo: prev.end, granularity },
    totals: { ...current, income: full ? current.income : null, net: full ? current.net : null, savingsRate: full ? current.savingsRate : null, averageDailySpend: Math.round(current.expenses / daysElapsed) },
    previous: { ...previous, income: full ? previous.income : null, net: full ? previous.net : null, savingsRate: full ? previous.savingsRate : null },
    byCategory,
    byCostCentre: ccNow.map((r) => ({ costCentreId: r._id, name: r.ref?.name ?? 'No cost centre', total: r.total, count: r.count })),
    series: [...series.values()],
    budgets,
    topExpenses,
  });
}

// GET /api/w/:workspaceId/reports/approvals?from=&to=   (Finance, Auditor, Owner, Admin)
export async function approvalsReport(req, res) {
  if (req.workspace.type !== 'company') throw new HttpError(400, 'The approval report is for company workspaces');
  const ws = req.workspace;
  const { from, to } = req.valid.query;
  const range = periodRange('monthly', ws);
  const start = from ?? range.start;
  const end = to ? new Date(new Date(to).getTime() + 86_400_000) : range.end;
  const match = { workspaceId: ws._id, type: 'expense', deletedAt: null, submittedAt: { $gte: start, $lt: end } };

  const [byStatus, byPerson, timing, byApprover, byCostCentre] = await Promise.all([
    Transaction.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$amount' } } }]),
    Transaction.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$createdBy',
          count: { $sum: 1 },
          total: { $sum: '$amount' },
          approved: { $sum: { $cond: [{ $eq: ['$status', 'approved'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $in: ['$status', ['pending_manager', 'pending_finance']] }, 1, 0] } },
          returned: { $sum: { $cond: [{ $eq: ['$status', 'returned'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0] } },
        },
      },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'u' } },
      { $unwind: '$u' },
      { $sort: { total: -1 } },
    ]),
    Transaction.aggregate([
      { $match: { ...match, status: 'approved', approvedAt: { $ne: null } } },
      { $group: { _id: null, avgMs: { $avg: { $subtract: ['$approvedAt', '$submittedAt'] } }, count: { $sum: 1 } } },
    ]),
    Approval.aggregate([
      { $match: { workspaceId: ws._id, action: { $in: ['approve', 'return', 'reject'] }, createdAt: { $gte: start, $lt: end } } },
      { $group: { _id: { actor: '$actorId', action: '$action' }, count: { $sum: 1 } } },
      { $lookup: { from: 'users', localField: '_id.actor', foreignField: '_id', as: 'u' } },
      { $unwind: '$u' },
    ]),
    Transaction.aggregate([
      { $match: match },
      { $group: { _id: '$costCentreId', count: { $sum: 1 }, total: { $sum: '$amount' }, pending: { $sum: { $cond: [{ $in: ['$status', ['pending_manager', 'pending_finance']] }, '$amount', 0] } } } },
      { $lookup: { from: 'costcentres', localField: '_id', foreignField: '_id', as: 'cc' } },
      { $unwind: { path: '$cc', preserveNullAndEmptyArrays: true } },
      { $sort: { total: -1 } },
    ]),
  ]);

  const approvers = new Map();
  for (const r of byApprover) {
    const key = String(r._id.actor);
    if (!approvers.has(key)) approvers.set(key, { userId: r._id.actor, name: `${r.u.firstName} ${r.u.lastName}`, approve: 0, return: 0, reject: 0 });
    approvers.get(key)[r._id.action] = r.count;
  }

  res.json({
    range: { from: start, to: end },
    byStatus: Object.fromEntries(byStatus.map((s) => [s._id, { count: s.count, total: s.total }])),
    byPerson: byPerson.map((p) => ({ userId: p._id, name: `${p.u.firstName} ${p.u.lastName}`, count: p.count, total: p.total, approved: p.approved, pending: p.pending, returned: p.returned, rejected: p.rejected })),
    byApprover: [...approvers.values()],
    byCostCentre: byCostCentre.map((c) => ({ costCentreId: c._id, name: c.cc?.name ?? 'No cost centre', count: c.count, total: c.total, pending: c.pending })),
    averageApprovalHours: timing[0] ? Math.round((timing[0].avgMs / 3_600_000) * 10) / 10 : null,
    approvedCount: timing[0]?.count ?? 0,
  });
}

// GET /api/w/:workspaceId/reports/reimbursements?status=&from=&to=
export async function reimbursementsReport(req, res) {
  if (req.workspace.type !== 'company') throw new HttpError(400, 'The reimbursement report is for company workspaces');
  res.json(await reimbursementData(req, req.valid.query));
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  // Quote when needed; a leading = + - @ is prefixed so spreadsheets don't run it as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const STATUS_LABEL = { draft: 'Draft', pending_manager: 'With manager', pending_finance: 'With Finance', approved: 'Approved', returned: 'Returned', rejected: 'Rejected' };

// GET /api/w/:workspaceId/export/transactions.csv?<same filters as the list>
export async function exportTransactionsCsv(req, res) {
  const filter = await buildListFilter(req, req.valid.query);
  const rows = await Transaction.find(filter).sort({ date: -1, _id: -1 }).limit(20_000).populate(POPULATE).lean();
  const zone = req.workspace.timezone;
  const company = req.workspace.type === 'company';

  const header = ['Date', 'Type', 'Description', 'Category', 'Account', 'To account', 'Amount (GBP)', ...(company ? ['Status', 'Paid by', 'Submitted by', 'Cost centre', 'Reimbursed'] : []), 'Tags'];
  const lines = [header.join(',')];
  for (const t of rows) {
    const signed = t.type === 'expense' ? -t.amount : t.amount;
    lines.push(
      [
        DateTime.fromJSDate(t.date, { zone }).toFormat('dd/LL/yyyy'),
        t.type,
        t.note,
        t.categoryId?.name ?? '',
        t.accountId?.name ?? '',
        t.toAccountId?.name ?? '',
        (signed / 100).toFixed(2),
        ...(company
          ? [STATUS_LABEL[t.status] ?? t.status, t.paidBy ?? '', t.createdBy ? `${t.createdBy.firstName} ${t.createdBy.lastName}` : '', t.costCentreId?.name ?? '', t.reimbursedAt ? DateTime.fromJSDate(t.reimbursedAt, { zone }).toFormat('dd/LL/yyyy') : '']
          : []),
        (t.tags ?? []).join(' '),
      ]
        .map(csvCell)
        .join(','),
    );
  }
  const name = `transactions-${DateTime.now().setZone(zone).toFormat('yyyy-LL-dd')}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send('﻿' + lines.join('\r\n')); // BOM so Excel reads £ correctly
}
