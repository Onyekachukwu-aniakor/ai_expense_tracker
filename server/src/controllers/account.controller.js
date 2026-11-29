import { audit, pick } from '../services/audit.service.js';
import { Account } from '../models/index.js';
import { HttpError, notFound } from '../utils/HttpError.js';
import { accountBalances } from '../services/balance.service.js';

const withBalance = (account, balances) => ({ ...account.toJSON(), balance: balances.get(String(account._id)) ?? account.openingBalance });

async function findAccount(req) {
  const account = await Account.findOne({ _id: req.params.accountId, workspaceId: req.workspace._id });
  if (!account) throw notFound('Account');
  return account;
}

// GET /api/w/:workspaceId/accounts
export async function listAccounts(req, res) {
  const filter = { workspaceId: req.workspace._id };
  if (req.query.includeArchived !== 'true') filter.archived = false;
  const [accounts, balances] = await Promise.all([Account.find(filter).sort({ isDefault: -1, createdAt: 1 }), accountBalances(req.workspace._id)]);
  const items = accounts.map((a) => withBalance(a, balances));
  const totalBalance = items.filter((a) => !a.archived).reduce((sum, a) => sum + a.balance, 0);
  res.json({ accounts: items, totalBalance });
}

// POST /api/w/:workspaceId/accounts
export async function createAccount(req, res) {
  const account = await Account.create({ ...req.body, workspaceId: req.workspace._id });
  await audit(req, { action: 'account.create', entity: 'account', entityId: account._id, summary: `Added account "${account.name}"`, after: pick(account, ['name', 'type', 'openingBalance']) });
  res.status(201).json({ account: { ...account.toJSON(), balance: account.openingBalance } });
}

// GET /api/w/:workspaceId/accounts/:accountId
export async function getAccount(req, res) {
  const account = await findAccount(req);
  res.json({ account: withBalance(account, await accountBalances(req.workspace._id)) });
}

// PATCH /api/w/:workspaceId/accounts/:accountId
export async function updateAccount(req, res) {
  const account = await findAccount(req);
  const { isDefault, ...fields } = req.body;
  const before = pick(account, ['name', 'type', 'openingBalance', 'archived', 'isDefault']);

  if (fields.archived && (account.isDefault || isDefault)) {
    throw new HttpError(409, 'Make another account the default before archiving this one', { code: 'DEFAULT_ACCOUNT' });
  }
  if (isDefault) {
    if (account.archived && fields.archived !== false) throw new HttpError(409, "An archived account can't be the default");
    await Account.updateMany({ workspaceId: req.workspace._id, isDefault: true }, { isDefault: false });
    account.isDefault = true;
  }
  Object.assign(account, fields);
  await account.save();
  await audit(req, { action: 'account.update', entity: 'account', entityId: account._id, summary: `Changed account "${account.name}"`, before, after: pick(account, ['name', 'type', 'openingBalance', 'archived', 'isDefault']) });
  res.json({ account: withBalance(account, await accountBalances(req.workspace._id)) });
}
