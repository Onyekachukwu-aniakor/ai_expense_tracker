import { Account, AlertLog, Approval, AuditLog, Budget, Category, CostCentre, Invite, Membership, Notification, RecurringRule, Transaction, Upload, Workspace } from '../models/index.js';
import { deleteRemote } from './storage.service.js';

// Default categories created with every workspace (scope §6.4).
const EXPENSE_CATEGORIES = [
  { name: 'Food & Groceries', color: '#16a34a', icon: 'shopping-basket' },
  { name: 'Transport', color: '#2563eb', icon: 'car' },
  { name: 'Rent/Housing', color: '#9333ea', icon: 'home' },
  { name: 'Utilities', color: '#0891b2', icon: 'zap' },
  { name: 'Health', color: '#dc2626', icon: 'heart-pulse' },
  { name: 'Entertainment', color: '#db2777', icon: 'film' },
  { name: 'Shopping', color: '#ea580c', icon: 'shopping-bag' },
  { name: 'Education', color: '#4f46e5', icon: 'graduation-cap' },
  { name: 'Other', color: '#64748b', icon: 'tag' },
];
const COMPANY_EXPENSE_CATEGORIES = [
  { name: 'Salaries', color: '#0d9488', icon: 'users' },
  { name: 'Office/Operations', color: '#ca8a04', icon: 'building' },
];
const INCOME_CATEGORIES = [
  { name: 'Salary', color: '#16a34a', icon: 'wallet' },
  { name: 'Sales', color: '#2563eb', icon: 'receipt' },
  { name: 'Freelance', color: '#9333ea', icon: 'briefcase' },
  { name: 'Other income', color: '#64748b', icon: 'plus-circle' },
];

/**
 * Creates a workspace with its owner membership, a "Main account" (£0) and
 * the default categories. Returns { workspace, membership, account }.
 */
export async function createWorkspace({ name, type, owner, isDemo = false, demoExpiresAt = null }) {
  const workspace = await Workspace.create({ name, type, ownerId: owner._id, isDemo, demoExpiresAt });
  const account = await Account.create({ workspaceId: workspace._id, name: 'Main account', type: 'bank', openingBalance: 0, isDefault: true });
  const membership = await Membership.create({
    workspaceId: workspace._id,
    userId: owner._id,
    role: 'owner',
    lastAccountId: account._id,
  });

  const expense = type === 'company' ? [...EXPENSE_CATEGORIES.slice(0, -1), ...COMPANY_EXPENSE_CATEGORIES, EXPENSE_CATEGORIES.at(-1)] : EXPENSE_CATEGORIES;
  await Category.insertMany([
    ...expense.map((c) => ({ ...c, type: 'expense', workspaceId: workspace._id })),
    ...INCOME_CATEGORIES.map((c) => ({ ...c, type: 'income', workspaceId: workspace._id })),
  ]);

  return { workspace, membership, account };
}

/** Permanently deletes a workspace and everything in it. */
export async function deleteWorkspaceData(workspaceId) {
  await Promise.all([
    Transaction.deleteMany({ workspaceId }),
    Budget.deleteMany({ workspaceId }),
    Category.deleteMany({ workspaceId }),
    Account.deleteMany({ workspaceId }),
    Notification.deleteMany({ workspaceId }),
    AlertLog.deleteMany({ workspaceId }),
    Membership.deleteMany({ workspaceId }),
    RecurringRule.deleteMany({ workspaceId }),
    Approval.deleteMany({ workspaceId }),
    CostCentre.deleteMany({ workspaceId }),
    Invite.deleteMany({ workspaceId }),
    AuditLog.deleteMany({ workspaceId }),
  ]);
  const uploads = await Upload.find({ workspaceId, provider: 'cloudinary' }).lean();
  for (const u of uploads) await deleteRemote(u);
  await Upload.deleteMany({ workspaceId });
  await Workspace.deleteOne({ _id: workspaceId });
}

/** Workspaces a user belongs to, with their role (for /me and the workspace switcher). */
export async function listUserWorkspaces(userId) {
  const memberships = await Membership.find({ userId }).populate('workspaceId').lean();
  return memberships
    .filter((m) => m.workspaceId)
    .map((m) => ({
      id: m.workspaceId._id,
      name: m.workspaceId.name,
      type: m.workspaceId.type,
      logoUploadId: m.workspaceId.logoUploadId ?? null,
      accentColor: m.workspaceId.accentColor ?? 'lime',
      pendingOwnerId: m.workspaceId.pendingOwnerId ?? null,
      role: m.role,
      isDemo: m.workspaceId.isDemo,
    }));
}
