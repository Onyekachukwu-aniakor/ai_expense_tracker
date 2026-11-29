import { z } from 'zod';
import { objectId, pence, period, queryBool, queryDate } from './common.js';

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(['individual', 'company']),
});

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    timezone: z.string().min(1).max(60).optional(),
    accentColor: z.enum(['lime', 'sky', 'violet', 'orange', 'mint', 'pink']).optional(),
    logoUploadId: objectId.nullable().optional(),
    weekStartDay: z.number().int().min(1).max(7).optional(),
    monthStartDay: z.number().int().min(1).max(28).optional(),
    approvalSettings: z
      .object({
        autoApproveLimit: pence.nullable().optional(),
        receiptRequiredAbove: z.number().int().min(0).optional(),
        reminderDays: z.number().int().min(1).max(30).optional(),
      })
      .optional(),
  })
  .strict();

// Accounts
const accountType = z.enum(['cash', 'bank', 'card', 'savings', 'other']);
export const createAccountSchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: accountType.default('bank'),
  openingBalance: z.number().int().default(0), // pence, may be negative (e.g. a card)
});
export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    type: accountType.optional(),
    openingBalance: z.number().int().optional(),
    archived: z.boolean().optional(),
    isDefault: z.literal(true).optional(),
  })
  .strict();

// Categories
export const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(60),
  type: z.enum(['income', 'expense']),
  parentId: objectId.nullable().optional(),
  color: z.string().max(20).optional(),
  icon: z.string().max(40).optional(),
});
export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    parentId: objectId.nullable().optional(),
    color: z.string().max(20).optional(),
    icon: z.string().max(40).optional(),
    archived: z.boolean().optional(),
  })
  .strict();
export const listCategoriesQuery = z.object({
  type: z.enum(['income', 'expense']).optional(),
  includeArchived: queryBool.optional(),
});

// Transactions
const txBase = {
  amount: pence,
  date: z.coerce.date(),
  accountId: objectId.optional(),
  categoryId: objectId.nullable().optional(),
  paymentMethod: z.string().max(40).nullable().optional(),
  note: z.string().max(500).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  receipt: z.object({ uploadId: objectId }).nullable().optional(), // from POST /api/uploads
  costCentreId: objectId.nullable().optional(),
  submit: z.boolean().optional(), // company expenses: false saves a Draft
};

export const createTransactionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('expense'), ...txBase, categoryId: objectId, paidBy: z.enum(['company', 'personal']).optional() }),
  z.object({ type: z.literal('income'), ...txBase }),
  z.object({ type: z.literal('transfer'), ...txBase, accountId: objectId, toAccountId: objectId, categoryId: z.null().optional() }),
]);

export const updateTransactionSchema = z
  .object({
    amount: pence.optional(),
    date: z.coerce.date().optional(),
    accountId: objectId.optional(),
    toAccountId: objectId.optional(),
    categoryId: objectId.nullable().optional(),
    paymentMethod: z.string().max(40).nullable().optional(),
    note: z.string().max(500).optional(),
    tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
    receipt: z.object({ uploadId: objectId }).nullable().optional(),
    costCentreId: objectId.nullable().optional(),
    submit: z.boolean().optional(), // resubmit a draft/returned company expense after saving
  })
  .strict();

export const listTransactionsQuery = z.object({
  from: queryDate.optional(),
  to: queryDate.optional(), // inclusive date; the whole day is included
  type: z.enum(['income', 'expense', 'transfer']).optional(),
  categoryId: objectId.optional(),
  accountId: objectId.optional(),
  tag: z.string().optional(),
  minAmount: z.coerce.number().int().min(0).optional(),
  maxAmount: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().max(100).optional(),
  status: z.enum(['draft', 'pending', 'pending_manager', 'pending_finance', 'approved', 'returned', 'rejected']).optional(),
  submittedBy: objectId.optional(),
  costCentreId: objectId.optional(),
  mine: queryBool.optional(),
  sort: z.enum(['date', '-date', 'amount', '-amount']).default('-date'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Budgets
export const createBudgetSchema = z.object({
  categoryId: objectId.nullable().optional(), // omit/null = overall budget
  costCentreId: objectId.nullable().optional(), // company: budget for one cost centre
  period,
  amount: pence,
  rollover: z.boolean().optional(),
});
export const updateBudgetSchema = z
  .object({ period: period.optional(), amount: pence.optional(), rollover: z.boolean().optional() })
  .strict();

// Dashboard
export const dashboardQuery = z.object({ from: queryDate.optional(), to: queryDate.optional() });

// Notifications
export const listNotificationsQuery = z.object({
  unread: queryBool.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const markReadSchema = z.object({ ids: z.array(objectId).optional(), all: z.boolean().optional() });

// Export (same filters as the list, without paging)
export const exportQuery = listTransactionsQuery.omit({ page: true, limit: true });

// Recurring rules
const recurringBase = {
  amount: pence,
  note: z.string().max(500).optional(),
  frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
  interval: z.number().int().min(1).max(12).optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().nullable().optional(),
  maxOccurrences: z.number().int().min(1).max(1000).nullable().optional(),
  accountId: objectId.optional(),
  costCentreId: objectId.nullable().optional(),
  submit: z.boolean().optional(),
};
export const createRecurringSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('expense'), ...recurringBase, categoryId: objectId, paidBy: z.enum(['company', 'personal']).optional() }),
  z.object({ type: z.literal('income'), ...recurringBase, categoryId: objectId.nullable().optional() }),
  z.object({ type: z.literal('transfer'), ...recurringBase, accountId: objectId, toAccountId: objectId }),
]);
export const updateRecurringSchema = z
  .object({
    amount: pence.optional(),
    note: z.string().max(500).optional(),
    categoryId: objectId.optional(),
    accountId: objectId.optional(),
    costCentreId: objectId.nullable().optional(),
    endDate: z.coerce.date().nullable().optional(),
    maxOccurrences: z.number().int().min(1).max(1000).nullable().optional(),
    submit: z.boolean().optional(),
  })
  .strict();
export const pauseSchema = z.object({ paused: z.boolean() });

// Approvals
export const approveSchema = z.object({ accountId: objectId.optional(), comment: z.string().trim().max(500).optional() });
export const commentSchema = z.object({ comment: z.string().trim().min(1, 'A reason is required').max(500) });
export const bulkApproveSchema = z.object({ ids: z.array(objectId).min(1).max(100), accountId: objectId.optional() });

// Reimbursements
export const reimbursementQuery = z.object({
  status: z.enum(['outstanding', 'reimbursed', 'all']).default('outstanding'),
  from: queryDate.optional(),
  to: queryDate.optional(),
});
export const markReimbursedSchema = z.object({ ids: z.array(objectId).min(1).max(500), reimbursed: z.boolean() });
export const reimbursedSchema = z.object({ reimbursed: z.boolean() });

// Reports
export const summaryQuery = z.object({ period: z.enum(['monthly', 'yearly']).default('monthly'), ref: queryDate.optional() });
export const rangeQuery = z.object({ from: queryDate.optional(), to: queryDate.optional() });

// CSV import (the browser parses the file and sends mapped rows)
const cell = z.union([z.string().max(200), z.number()]).optional().nullable();
export const importSchema = z.object({
  rows: z
    .array(z.object({ date: cell, description: cell, amount: cell, type: z.enum(['income', 'expense']).optional(), category: cell }))
    .min(1, 'The file has no rows')
    .max(2000, 'Import up to 2,000 rows at a time'),
  accountId: objectId.optional(),
  defaultExpenseCategoryId: objectId.optional(),
  defaultIncomeCategoryId: objectId.optional(),
  skipDuplicates: z.boolean().optional(),
});

// Members, invites, cost centres
const companyRole = z.enum(['admin', 'finance', 'member', 'auditor']);
export const updateMemberSchema = z
  .object({ role: companyRole.optional(), lineManagerId: objectId.nullable().optional(), defaultCostCentreId: objectId.nullable().optional() })
  .strict();
export const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address')),
  role: companyRole,
  lineManagerId: objectId.nullable().optional(),
  defaultCostCentreId: objectId.nullable().optional(),
});
export const transferOwnershipSchema = z.object({ userId: objectId });
export const auditLogQuery = z.object({
  entity: z.enum(['transaction', 'member', 'budget', 'account', 'category', 'workspace', 'invite', 'costCentre', 'recurring']).optional(),
  before: queryDate.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const reverseSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason').max(300), amount: pence.optional() });
export const createCostCentreSchema = z.object({ name: z.string().trim().min(1).max(60) });
export const updateCostCentreSchema = z.object({ name: z.string().trim().min(1).max(60).optional(), archived: z.boolean().optional() }).strict();
