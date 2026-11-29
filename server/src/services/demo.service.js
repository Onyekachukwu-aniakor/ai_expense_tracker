// "Try the demo" (scope §12). Each visitor gets their own copy of the demo data,
// which the daily cron job deletes after 24 hours: a company workspace with a
// Member / Line manager / Finance role switcher, plus a personal demo workspace.
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import { Account, Budget, Category, Membership, Session, Transaction, User, Workspace } from '../models/index.js';
import { createCompanyDemo } from './demoCompany.service.js';
import { randomToken } from '../utils/tokens.js';
import { createWorkspace, deleteWorkspaceData } from './workspace.service.js';

const DEMO_HOURS = 24;

// Small deterministic random generator so every demo looks the same.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Fills a workspace with ~3 months of realistic GBP data. */
export async function seedPersonalData(workspace, user, mainAccount) {
  const zone = workspace.timezone;
  const rand = seeded(42);
  const pick = (min, max) => Math.round(min + rand() * (max - min));

  await Account.updateOne({ _id: mainAccount._id }, { name: 'Current account', openingBalance: 185000 });
  const savings = await Account.create({ workspaceId: workspace._id, name: 'Savings', type: 'savings', openingBalance: 420000 });
  const card = await Account.create({ workspaceId: workspace._id, name: 'Credit card', type: 'card', openingBalance: 0 });

  const cats = Object.fromEntries((await Category.find({ workspaceId: workspace._id }).lean()).map((c) => [c.name, c._id]));
  const now = DateTime.now().setZone(zone);
  const docs = [];
  const add = (type, amount, date, categoryName, accountId, note, extra = {}) => {
    if (date > now) return;
    docs.push({
      workspaceId: workspace._id,
      createdBy: user._id,
      type,
      amount,
      date: date.toJSDate(),
      categoryId: categoryName ? cats[categoryName] : null,
      accountId,
      note,
      status: 'approved',
      ...extra,
    });
  };

  for (let m = 2; m >= 0; m--) {
    const month = now.minus({ months: m }).startOf('month');
    add('income', 285000, month.set({ day: 1, hour: 9 }), 'Salary', mainAccount._id, 'Monthly salary');
    if (m !== 1) add('income', pick(30000, 60000), month.set({ day: 18, hour: 14 }), 'Freelance', mainAccount._id, 'Logo design project');
    add('expense', 115000, month.set({ day: 1, hour: 10 }), 'Rent/Housing', mainAccount._id, 'Rent', { paymentMethod: 'bank_transfer', tags: ['bills'] });
    add('expense', pick(9000, 13000), month.set({ day: 5, hour: 8 }), 'Utilities', mainAccount._id, 'Energy bill', { paymentMethod: 'direct_debit', tags: ['bills'] });
    add('expense', 3500, month.set({ day: 7, hour: 8 }), 'Utilities', mainAccount._id, 'Broadband', { paymentMethod: 'direct_debit', tags: ['bills'] });
    add('expense', 1099, month.set({ day: 12, hour: 20 }), 'Entertainment', card._id, 'Streaming subscription', { paymentMethod: 'card' });
    add('transfer', 30000, month.set({ day: 2, hour: 9 }), null, mainAccount._id, 'Monthly savings', { toAccountId: savings._id });

    for (let week = 0; week < 5; week++) {
      const day = 3 + week * 6;
      if (day > month.daysInMonth) break;
      add('expense', pick(4500, 9500), month.set({ day, hour: 17 }), 'Food & Groceries', card._id, 'Weekly shop', { paymentMethod: 'card' });
      add('expense', pick(1200, 3200), month.set({ day: Math.min(day + 2, month.daysInMonth), hour: 8 }), 'Transport', mainAccount._id, 'Train fares', { paymentMethod: 'card' });
      if (rand() > 0.4) add('expense', pick(1500, 6500), month.set({ day: Math.min(day + 3, month.daysInMonth), hour: 19 }), 'Entertainment', card._id, 'Dinner out', { paymentMethod: 'card' });
      if (rand() > 0.6) add('expense', pick(2000, 9000), month.set({ day: Math.min(day + 1, month.daysInMonth), hour: 13 }), 'Shopping', card._id, 'Clothes', { paymentMethod: 'card' });
    }
    if (m === 1) add('expense', 6500, month.set({ day: 21, hour: 11 }), 'Health', mainAccount._id, 'Dentist', { paymentMethod: 'card' });
  }
  await Transaction.insertMany(docs);

  await Budget.insertMany([
    { workspaceId: workspace._id, categoryId: null, period: 'monthly', amount: 230000 },
    { workspaceId: workspace._id, categoryId: cats['Food & Groceries'], period: 'monthly', amount: 30000 },
    { workspaceId: workspace._id, categoryId: cats['Entertainment'], period: 'monthly', amount: 12000 },
    { workspaceId: workspace._id, categoryId: cats['Transport'], period: 'weekly', amount: 3000 },
  ]);
}

/**
 * Creates a visitor's demo copy: the company demo (signed in as Finance) and a
 * personal demo workspace that all three switchable identities can open.
 * Returns { user, workspace, demoExpiresAt }.
 */
export async function createDemo() {
  const demoExpiresAt = new Date(Date.now() + DEMO_HOURS * 60 * 60 * 1000);
  const groupId = randomToken(12);
  const { users, workspace: company } = await createCompanyDemo({ demoExpiresAt, groupId });
  const { jordan, priya, tom } = users;

  const { workspace: personal, account } = await createWorkspace({ name: 'Personal (demo)', type: 'individual', owner: jordan, isDemo: true, demoExpiresAt });
  await seedPersonalData(personal, jordan, account);
  await Membership.insertMany([priya, tom].map((u) => ({ workspaceId: personal._id, userId: u._id, role: 'owner', lastAccountId: account._id })));

  await User.updateMany({ _id: { $in: [jordan._id, priya._id, tom._id] } }, { lastWorkspaceId: company._id });
  jordan.lastWorkspaceId = company._id;
  return { user: jordan, workspace: company, demoExpiresAt };
}

/** Signs the visitor in as another identity of the same demo copy. */
export async function demoIdentity(user, role) {
  if (!user.isDemo || !user.demoGroupId) return null;
  const target = await User.findOne({ demoGroupId: user.demoGroupId, demoRole: role });
  if (target && user.lastWorkspaceId) {
    target.lastWorkspaceId = user.lastWorkspaceId;
    await target.save();
  }
  return target;
}

/** Deletes expired demo users and workspaces (run by the daily cron job). */
export async function cleanupExpiredDemos(now = new Date()) {
  const workspaces = await Workspace.find({ isDemo: true, demoExpiresAt: { $lte: now } }, { _id: 1 }).lean();
  for (const w of workspaces) await deleteWorkspaceData(w._id);
  const users = await User.find({ isDemo: true, demoExpiresAt: { $lte: now } }, { _id: 1 }).lean();
  const ids = users.map((u) => u._id);
  await Session.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ _id: { $in: ids } });
  return { workspaces: workspaces.length, users: ids.length };
}
