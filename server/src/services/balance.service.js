import { Account, Transaction } from '../models/index.js';

// Only approved, not-deleted transactions affect balances, budgets and reports.
export const countedFilter = (workspaceId) => ({ workspaceId, status: 'approved', deletedAt: null });

/**
 * Current balance of each account:
 *   opening balance + income + transfers in − expenses − transfers out
 * Returns a Map of accountId (string) → balance in pence.
 */
export async function accountBalances(workspaceId) {
  const accounts = await Account.find({ workspaceId }).lean();
  const balances = new Map(accounts.map((a) => [String(a._id), a.openingBalance]));

  const rows = await Transaction.aggregate([
    { $match: countedFilter(workspaceId) },
    {
      $facet: {
        out: [
          { $match: { type: { $in: ['expense', 'transfer'] }, accountId: { $ne: null } } },
          { $group: { _id: '$accountId', total: { $sum: '$amount' } } },
        ],
        in: [
          { $match: { type: 'income', accountId: { $ne: null } } },
          { $group: { _id: '$accountId', total: { $sum: '$amount' } } },
        ],
        transferIn: [
          { $match: { type: 'transfer', toAccountId: { $ne: null } } },
          { $group: { _id: '$toAccountId', total: { $sum: '$amount' } } },
        ],
      },
    },
  ]);

  const add = (list, sign) => {
    for (const { _id, total } of list) {
      const key = String(_id);
      if (balances.has(key)) balances.set(key, balances.get(key) + sign * total);
    }
  };
  add(rows[0].out, -1);
  add(rows[0].in, 1);
  add(rows[0].transferIn, 1);
  return balances;
}
