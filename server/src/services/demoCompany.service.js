// Company demo (scope §12): "Northwind Studio Ltd" with 3 cost centres, 4 accounts,
// ~6 months of £ transactions, budgets near/over their limits, recurring bills and
// expenses at every approval status. Each visitor gets their own copy with three
// identities they can switch between: Member (Tom), Line manager (Priya), Finance (Jordan).
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import { Account, Approval, Budget, Category, CostCentre, Membership, Notification, RecurringRule, Transaction, User } from '../models/index.js';
import { randomToken } from '../utils/tokens.js';
import { createWorkspace } from './workspace.service.js';

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Creates the demo identities and the company workspace. Returns { users, workspace }. */
export async function createCompanyDemo({ demoExpiresAt, groupId }) {
  const passwordHash = await bcrypt.hash(randomToken(), 10); // nobody can log in with a password
  const mk = (firstName, lastName, demoRole = null) =>
    User.create({
      firstName,
      lastName,
      email: `demo-${randomToken(8).toLowerCase()}@demo.invalid`,
      passwordHash,
      emailVerifiedAt: new Date(),
      isDemo: true,
      demoExpiresAt,
      demoGroupId: groupId,
      demoRole,
      onboardedAt: new Date(),
    });

  const alex = await mk('Alex', 'Morgan'); // Owner (not a switchable role)
  const jordan = await mk('Jordan', 'Blake', 'finance');
  const priya = await mk('Priya', 'Shah', 'line_manager');
  const tom = await mk('Tom', 'Ellis', 'member');
  const sara = await mk('Sara', 'Kim');
  const leo = await mk('Leo', 'Grant');

  const { workspace: ws, account: main } = await createWorkspace({ name: 'Northwind Studio Ltd', type: 'company', owner: alex, isDemo: true, demoExpiresAt });
  const wsId = ws._id;
  const zone = ws.timezone;

  const [marketing, operations, product] = await CostCentre.insertMany(['Marketing', 'Operations', 'Product'].map((name) => ({ workspaceId: wsId, name })));
  await Membership.insertMany([
    { workspaceId: wsId, userId: jordan._id, role: 'finance', defaultCostCentreId: operations._id },
    { workspaceId: wsId, userId: priya._id, role: 'member', lineManagerId: alex._id, defaultCostCentreId: marketing._id },
    { workspaceId: wsId, userId: tom._id, role: 'member', lineManagerId: priya._id, defaultCostCentreId: marketing._id },
    { workspaceId: wsId, userId: sara._id, role: 'member', lineManagerId: priya._id, defaultCostCentreId: marketing._id },
    { workspaceId: wsId, userId: leo._id, role: 'member', defaultCostCentreId: product._id },
  ]);
  await Membership.updateOne({ workspaceId: wsId, userId: alex._id }, { defaultCostCentreId: operations._id });

  await Account.updateOne({ _id: main._id }, { name: 'Business current', openingBalance: 4_800_000 });
  const card = await Account.create({ workspaceId: wsId, name: 'Company card', type: 'card', openingBalance: 0 });
  const petty = await Account.create({ workspaceId: wsId, name: 'Petty cash', type: 'cash', openingBalance: 50_000 });
  await Account.create({ workspaceId: wsId, name: 'Tax reserve', type: 'savings', openingBalance: 1_200_000 });

  const cats = Object.fromEntries((await Category.find({ workspaceId: wsId }).lean()).map((c) => [c.name, c._id]));
  const now = DateTime.now().setZone(zone);
  const rand = seeded(7);
  const between = (a, b) => Math.round(a + rand() * (b - a));
  const txs = [];
  const approvals = [];
  const t = (data) => {
    const doc = { _id: new Transaction()._id, workspaceId: wsId, tags: [], ...data };
    txs.push(doc);
    return doc;
  };
  const trail = (tx, steps) => {
    let at = DateTime.fromJSDate(tx.submittedAt ?? tx.date);
    for (const [action, step, actor, comment = ''] of steps) {
      approvals.push({ workspaceId: wsId, transactionId: tx._id, action, step, actorId: actor._id, comment, createdAt: at.toJSDate() });
      at = at.plus({ hours: between(3, 30) });
    }
  };

  // ── Six months of history ──────────────────────────────────────────────────
  const staff = [
    { u: tom, cc: marketing, lm: priya },
    { u: sara, cc: marketing, lm: priya },
    { u: priya, cc: marketing, lm: alex },
    { u: leo, cc: product, lm: null },
  ];
  const personalItems = [
    ['Train to Manchester', 'Transport', 6000, 12000],
    ['Client lunch', 'Entertainment', 3500, 9000],
    ['Taxi to client', 'Transport', 1800, 4500],
    ['Conference ticket', 'Education', 15000, 40000],
    ['Hotel — Leeds', 'Rent/Housing', 9000, 16000],
  ];
  for (let m = 5; m >= 0; m--) {
    const month = now.minus({ months: m }).startOf('month');
    const at = (day, hour = 10) => month.set({ day: Math.min(day, month.daysInMonth), hour });
    const past = (d) => d <= now;

    // Money in (Finance records income; no approval)
    for (const [day, amt, who] of [[3, between(1_400_000, 1_900_000), 'Retainer — Harbour & Co'], [17, between(600_000, 1_100_000), 'Project — Lumen Apps']]) {
      if (past(at(day))) t({ createdBy: jordan._id, type: 'income', amount: amt, date: at(day).toJSDate(), note: who, categoryId: cats['Sales'], accountId: main._id, status: 'approved', approvedAt: at(day).toJSDate() });
    }
    // Recurring company bills (posted by the rules below)
    if (past(at(1))) t({ createdBy: jordan._id, type: 'expense', amount: 420_000, date: at(1).toJSDate(), note: 'Office rent', categoryId: cats['Office/Operations'], costCentreId: operations._id, accountId: main._id, paidBy: 'company', status: 'approved', approvedAt: at(1).toJSDate(), recurringRuleKey: 'rent' });
    if (past(at(2))) t({ createdBy: jordan._id, type: 'expense', amount: 26_400, date: at(2).toJSDate(), note: 'Google Workspace', categoryId: cats['Office/Operations'], costCentreId: operations._id, accountId: card._id, paidBy: 'company', status: 'approved', approvedAt: at(2).toJSDate(), recurringRuleKey: 'gws' });
    if (past(at(25))) t({ createdBy: jordan._id, type: 'expense', amount: 1_850_000, date: at(25).toJSDate(), note: 'Salaries', categoryId: cats['Salaries'], costCentreId: operations._id, accountId: main._id, paidBy: 'company', status: 'approved', approvedAt: at(25).toJSDate() });

    // Staff expenses: approved through both steps (older ones reimbursed)
    staff.forEach((s, i) => {
      for (let k = 0; k < 2; k++) {
        const day = 4 + i * 5 + k * 9;
        const d = at(day, 12);
        if (!past(d.plus({ days: 3 })) || m === 0) continue; // the current month is seeded separately below
        const [note, cat, lo, hi] = personalItems[(i + k + m) % personalItems.length];
        const personal = (i + k) % 2 === 0;
        const tx = t({
          createdBy: s.u._id,
          type: 'expense',
          amount: between(lo, hi),
          date: d.toJSDate(),
          note,
          categoryId: cats[cat],
          costCentreId: s.cc._id,
          paidBy: personal ? 'personal' : 'company',
          accountId: personal ? null : card._id,
          status: 'approved',
          submittedAt: d.plus({ hours: 2 }).toJSDate(),
          approvedAt: d.plus({ days: 2 }).toJSDate(),
          reimbursedAt: personal && m >= 2 ? d.plus({ days: 10 }).toJSDate() : null,
          reimbursedBy: personal && m >= 2 ? jordan._id : null,
        });
        trail(tx, [['submit', s.lm ? 'manager' : 'finance', s.u], ...(s.lm ? [['approve', 'manager', s.lm]] : []), ['approve', 'finance', jordan]]);
      }
    });
    // Software for Product
    if (past(at(9))) {
      const tx = t({ createdBy: leo._id, type: 'expense', amount: between(14_000, 48_000), date: at(9).toJSDate(), note: 'Figma & dev tools', categoryId: cats['Office/Operations'], costCentreId: product._id, paidBy: 'company', accountId: card._id, status: 'approved', submittedAt: at(9).toJSDate(), approvedAt: at(10).toJSDate() });
      trail(tx, [['submit', 'finance', leo], ['approve', 'finance', jordan]]);
    }
  }

  // ── This month: something at every approval status ─────────────────────────
  const d = (daysAgo, hour = 11) => now.minus({ days: daysAgo }).set({ hour, minute: 0 });
  const cur = (data) => t({ type: 'expense', costCentreId: marketing._id, ...data });
  // Marketing spend so the Marketing budget sits near its limit
  const mk1 = cur({ createdBy: priya._id, amount: 245_000, date: d(12).toJSDate(), note: 'Brand photoshoot', categoryId: cats['Entertainment'], paidBy: 'company', accountId: card._id, status: 'approved', submittedAt: d(12).toJSDate(), approvedAt: d(10).toJSDate() });
  trail(mk1, [['submit', 'manager', priya], ['approve', 'manager', alex], ['approve', 'finance', jordan]]);
  const mk2 = cur({ createdBy: sara._id, amount: 186_040, date: d(9).toJSDate(), note: 'Trade show stand', categoryId: cats['Education'], paidBy: 'company', accountId: card._id, status: 'approved', submittedAt: d(9).toJSDate(), approvedAt: d(7).toJSDate() });
  trail(mk2, [['submit', 'manager', sara], ['approve', 'manager', priya], ['approve', 'finance', jordan]]);
  const owed = cur({ createdBy: tom._id, amount: 6_410, date: d(8).toJSDate(), note: 'Train to Bristol', categoryId: cats['Transport'], paidBy: 'personal', status: 'approved', submittedAt: d(8).toJSDate(), approvedAt: d(6).toJSDate() });
  trail(owed, [['submit', 'manager', tom], ['approve', 'manager', priya], ['approve', 'finance', jordan]]);
  // Waiting for Finance
  const pf1 = cur({ createdBy: tom._id, amount: 18_640, date: d(4).toJSDate(), note: 'Client dinner — Hawksmoor', categoryId: cats['Entertainment'], paidBy: 'personal', status: 'pending_finance', submittedAt: d(4).toJSDate() });
  trail(pf1, [['submit', 'manager', tom], ['approve', 'manager', priya]]);
  const pf2 = cur({ createdBy: leo._id, costCentreId: product._id, amount: 14_400, date: d(2).toJSDate(), note: 'Figma — annual seat', categoryId: cats['Office/Operations'], paidBy: 'company', status: 'pending_finance', submittedAt: d(2).toJSDate() });
  trail(pf2, [['submit', 'finance', leo]]);
  const pf3 = cur({ createdBy: sara._id, amount: 39_900, date: d(1).toJSDate(), note: 'Brighton SEO ticket', categoryId: cats['Education'], paidBy: 'personal', status: 'pending_finance', submittedAt: d(1).toJSDate() });
  trail(pf3, [['submit', 'manager', sara], ['approve', 'manager', priya]]);
  // Waiting for the line manager (Priya)
  const pm1 = cur({ createdBy: tom._id, amount: 9_230, date: d(5).toJSDate(), note: 'Train to Manchester', categoryId: cats['Transport'], paidBy: 'personal', status: 'pending_manager', currentApproverId: priya._id, submittedAt: d(5).toJSDate() });
  trail(pm1, [['submit', 'manager', tom]]);
  const pm2 = cur({ createdBy: sara._id, amount: 4_260, date: d(1).toJSDate(), note: 'Pret — team breakfast', categoryId: cats['Food & Groceries'], paidBy: 'personal', status: 'pending_manager', currentApproverId: priya._id, submittedAt: d(1).toJSDate() });
  trail(pm2, [['submit', 'manager', sara]]);
  // Returned by Finance (needs a receipt), a draft and a rejected one
  const ret = cur({ createdBy: tom._id, amount: 3_850, date: d(6).toJSDate(), note: 'Taxi — Heathrow', categoryId: cats['Transport'], paidBy: 'personal', status: 'returned', returnedAtStep: 'finance', returnedAmount: 3_850, submittedAt: d(6).toJSDate() });
  trail(ret, [['submit', 'manager', tom], ['approve', 'manager', priya], ['return', 'finance', jordan, 'Receipt required above £25.00 — please attach it and resubmit.']]);
  cur({ createdBy: tom._id, amount: 960, date: d(0, 9).toJSDate(), note: 'Client coffee — Ozone', categoryId: cats['Food & Groceries'], paidBy: 'personal', status: 'draft' });
  const rej = cur({ createdBy: tom._id, amount: 12_900, date: d(14).toJSDate(), note: 'Noise-cancelling headphones', categoryId: cats['Shopping'], paidBy: 'personal', status: 'rejected', submittedAt: d(14).toJSDate() });
  trail(rej, [['submit', 'manager', tom], ['reject', 'manager', priya, 'Personal equipment is not covered by the expenses policy.']]);

  // ── Recurring rules (already posted up to this month) ──────────────────────
  const startOf = now.minus({ months: 5 }).startOf('month');
  const ruleFor = async (key, data) => {
    const posted = txs.filter((x) => x.recurringRuleKey === key);
    const rule = await RecurringRule.create({
      workspaceId: wsId,
      createdBy: jordan._id,
      type: 'expense',
      frequency: 'monthly',
      interval: 1,
      status: 'approved',
      approvedAt: startOf.toJSDate(),
      paidBy: 'company',
      nextIndex: posted.length,
      postedCount: posted.length,
      ...data,
    });
    const next = DateTime.fromJSDate(rule.startDate, { zone }).plus({ months: posted.length }).toJSDate();
    rule.nextRunAt = next;
    await rule.save();
    for (const p of posted) p.recurringRuleId = rule._id;
  };
  await ruleFor('rent', { amount: 420_000, note: 'Office rent', categoryId: cats['Office/Operations'], costCentreId: operations._id, accountId: main._id, startDate: startOf.set({ day: 1 }).toJSDate() });
  await ruleFor('gws', { amount: 26_400, note: 'Google Workspace', categoryId: cats['Office/Operations'], costCentreId: operations._id, accountId: card._id, startDate: startOf.set({ day: 2 }).toJSDate() });
  await RecurringRule.create({
    workspaceId: wsId,
    createdBy: tom._id,
    type: 'expense',
    amount: 1_499,
    note: 'Phone plan',
    categoryId: cats['Utilities'],
    costCentreId: marketing._id,
    paidBy: 'personal',
    frequency: 'monthly',
    startDate: now.plus({ days: 3 }).startOf('day').toJSDate(),
    status: 'pending_manager',
    currentApproverId: priya._id,
    submittedAt: d(1).toJSDate(),
  });

  await Transaction.insertMany(txs.map(({ recurringRuleKey, ...rest }) => rest), { ordered: false });
  await Approval.insertMany(approvals);

  await Budget.insertMany([
    { workspaceId: wsId, categoryId: null, period: 'monthly', amount: 3_500_000, startDate: startOf.toJSDate() },
    { workspaceId: wsId, costCentreId: marketing._id, period: 'monthly', amount: 500_000, startDate: startOf.toJSDate() },
    { workspaceId: wsId, costCentreId: product._id, period: 'monthly', amount: 150_000, startDate: startOf.toJSDate(), rollover: true },
    { workspaceId: wsId, costCentreId: operations._id, period: 'monthly', amount: 3_000_000, startDate: startOf.toJSDate() },
    { workspaceId: wsId, categoryId: cats['Transport'], period: 'monthly', amount: 30_000, startDate: startOf.toJSDate() },
  ]);

  const note = (userId, type, title, link) => ({ workspaceId: wsId, userId, type, title, body: '', link });
  await Notification.insertMany([
    note(priya._id, 'approval_requested', 'Tom submitted "Train to Manchester" (£92.30) for your approval', '/approvals'),
    note(priya._id, 'approval_requested', 'Sara submitted "Pret — team breakfast" (£42.60) for your approval', '/approvals'),
    note(jordan._id, 'approval_requested', '"Client dinner — Hawksmoor" (£186.40) is waiting for Finance approval', '/approvals'),
    note(jordan._id, 'budget_warning', 'Marketing monthly budget is over 80%', '/budgets'),
    note(tom._id, 'approval_returned', '"Taxi — Heathrow" (£38.50) was returned for changes', '/transactions'),
    note(tom._id, 'approval_approved', '"Train to Bristol" (£64.10) was approved', '/reimbursements'),
  ]);

  return { users: { alex, jordan, priya, tom }, workspace: ws };
}
