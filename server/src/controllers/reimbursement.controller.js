import { Transaction } from '../models/index.js';
import { HttpError } from '../utils/HttpError.js';
import { seesEverything } from '../middleware/workspace.js';
import { notify } from '../services/notify.service.js';
import { formatGBP } from '../utils/money.js';

/**
 * Approved Personal (out-of-pocket) company expenses, grouped by member (scope §6.3, §8).
 * Members see only their own; Finance/Admin/Auditor/Owner see everyone's.
 */
export async function reimbursementData(req, { status = 'outstanding', from, to } = {}) {
  const filter = { workspaceId: req.workspace._id, type: 'expense', paidBy: 'personal', status: 'approved', deletedAt: null };
  if (!seesEverything(req)) filter.createdBy = req.user._id;
  if (status === 'outstanding') filter.reimbursedAt = null;
  if (status === 'reimbursed') filter.reimbursedAt = { $ne: null };
  if (from || to) {
    filter.approvedAt = {};
    if (from) filter.approvedAt.$gte = from;
    if (to) filter.approvedAt.$lt = new Date(new Date(to).getTime() + 86_400_000);
  }

  const items = await Transaction.find(filter)
    .sort({ approvedAt: 1 })
    .populate([
      { path: 'createdBy', select: 'firstName lastName email' },
      { path: 'categoryId', select: 'name color' },
      { path: 'reimbursedBy', select: 'firstName lastName' },
    ]);

  const groups = new Map();
  for (const tx of items) {
    const u = tx.createdBy;
    const key = String(u?._id ?? 'unknown');
    if (!groups.has(key)) {
      groups.set(key, { user: u ? { id: u._id, name: `${u.firstName} ${u.lastName}`, email: u.email } : null, outstanding: 0, reimbursed: 0, count: 0, items: [] });
    }
    const g = groups.get(key);
    g.count++;
    g[tx.reimbursedAt ? 'reimbursed' : 'outstanding'] += tx.amount;
    g.items.push(tx);
  }
  const list = [...groups.values()].sort((a, b) => b.outstanding - a.outstanding);
  return {
    groups: list,
    totals: {
      outstanding: list.reduce((s, g) => s + g.outstanding, 0),
      reimbursed: list.reduce((s, g) => s + g.reimbursed, 0),
      people: list.filter((g) => g.outstanding > 0).length,
      items: items.length,
    },
  };
}

// GET /api/w/:workspaceId/reimbursements?status=outstanding|reimbursed|all
export async function listReimbursements(req, res) {
  if (req.workspace.type !== 'company') throw new HttpError(400, 'Reimbursements are for company workspaces');
  res.json(await reimbursementData(req, req.valid.query));
}

// POST /api/w/:workspaceId/reimbursements/mark   body: { ids: [...], reimbursed: true|false }
export async function markReimbursed(req, res) {
  const { ids, reimbursed } = req.body;
  const filter = { _id: { $in: ids }, workspaceId: req.workspace._id, type: 'expense', paidBy: 'personal', status: 'approved', deletedAt: null };
  const items = await Transaction.find({ ...filter, reimbursedAt: reimbursed ? null : { $ne: null } });
  const now = new Date();
  await Transaction.updateMany(
    { _id: { $in: items.map((t) => t._id) } },
    reimbursed ? { reimbursedAt: now, reimbursedBy: req.user._id } : { reimbursedAt: null, reimbursedBy: null },
  );

  if (reimbursed) {
    // One notification per person, with their total.
    const byUser = new Map();
    for (const t of items) byUser.set(String(t.createdBy), (byUser.get(String(t.createdBy)) ?? 0) + t.amount);
    for (const [userId, total] of byUser) {
      await notify(req.workspace._id, [userId], { type: 'reimbursed', title: `${formatGBP(total)} of your expenses was marked reimbursed`, link: '/reimbursements' });
    }
  }
  res.json({ updated: items.length, total: items.reduce((s, t) => s + t.amount, 0) });
}
