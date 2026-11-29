// Everything under /api/w/:workspaceId. loadWorkspace checks membership first,
// then each route adds its role check (scope §4 and §13).
import { Router } from 'express';
import * as workspaces from '../controllers/workspace.controller.js';
import * as accounts from '../controllers/account.controller.js';
import * as categories from '../controllers/category.controller.js';
import * as transactions from '../controllers/transaction.controller.js';
import * as budgets from '../controllers/budget.controller.js';
import * as dashboard from '../controllers/dashboard.controller.js';
import * as notifications from '../controllers/notification.controller.js';
import * as approvals from '../controllers/approval.controller.js';
import * as recurring from '../controllers/recurring.controller.js';
import * as reimbursements from '../controllers/reimbursement.controller.js';
import * as reports from '../controllers/report.controller.js';
import * as imports from '../controllers/import.controller.js';
import * as members from '../controllers/member.controller.js';
import { blockDemo, requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { CAN_WRITE, MANAGES_MONEY, MANAGES_SETTINGS, SEES_EVERYTHING, loadWorkspace, requireRole } from '../middleware/workspace.js';
import { idParam } from '../validators/common.js';
import * as v from '../validators/workspace.validators.js';

const router = Router({ mergeParams: true });
router.use(requireAuth, loadWorkspace);

// Workspace
router.get('/', workspaces.getWorkspace);
router.patch('/', requireRole(...MANAGES_SETTINGS), validate({ body: v.updateWorkspaceSchema }), workspaces.updateWorkspace);
router.delete('/', blockDemo, requireRole('owner'), workspaces.deleteWorkspace);
router.post('/transfer-ownership', blockDemo, requireRole('owner'), validate({ body: v.transferOwnershipSchema }), workspaces.requestOwnershipTransfer);
router.post('/transfer-ownership/accept', workspaces.acceptOwnershipTransfer);
router.delete('/transfer-ownership', workspaces.cancelOwnershipTransfer);
router.get('/audit-log', requireRole('owner', 'admin', 'auditor'), validate({ query: v.auditLogQuery }), workspaces.getAuditLog);

// Dashboard
router.get('/dashboard', validate({ query: v.dashboardQuery }), dashboard.getDashboard);

// Accounts — balances are hidden from company Members (they can still record expenses)
router.get('/accounts', requireRole(...SEES_EVERYTHING), accounts.listAccounts);
router.post('/accounts', requireRole(...MANAGES_MONEY), validate({ body: v.createAccountSchema }), accounts.createAccount);
router.get('/accounts/:accountId', requireRole(...SEES_EVERYTHING), validate({ params: idParam('accountId') }), accounts.getAccount);
router.patch('/accounts/:accountId', requireRole(...MANAGES_MONEY), validate({ params: idParam('accountId'), body: v.updateAccountSchema }), accounts.updateAccount);

// Categories
router.get('/categories', validate({ query: v.listCategoriesQuery }), categories.listCategories);
router.post('/categories', requireRole(...MANAGES_SETTINGS), validate({ body: v.createCategorySchema }), categories.createCategory);
router.patch('/categories/:categoryId', requireRole(...MANAGES_SETTINGS), validate({ params: idParam('categoryId'), body: v.updateCategorySchema }), categories.updateCategory);

// Transactions (income, expenses, transfers)
const txParams = validate({ params: idParam('txId') });
router.get('/transactions', validate({ query: v.listTransactionsQuery }), transactions.listTransactions);
router.get('/transactions/tags', transactions.listTags);
router.post('/transactions', requireRole(...CAN_WRITE), validate({ body: v.createTransactionSchema }), transactions.createTransaction);
router.get('/transactions/:txId', txParams, transactions.getTransaction);
router.patch('/transactions/:txId', requireRole(...CAN_WRITE), txParams, validate({ body: v.updateTransactionSchema }), transactions.updateTransaction);
router.delete('/transactions/:txId', requireRole(...CAN_WRITE), txParams, transactions.deleteTransaction);
router.post('/transactions/:txId/restore', requireRole(...CAN_WRITE), txParams, transactions.restoreTransaction);
router.post('/transactions/:txId/submit', requireRole(...CAN_WRITE), txParams, transactions.submitTransaction);
router.post('/transactions/:txId/withdraw', requireRole(...CAN_WRITE), txParams, transactions.withdrawTransaction);
router.get('/transactions/:txId/timeline', txParams, transactions.getTimeline);
router.post('/transactions/:txId/reverse', requireRole(...MANAGES_MONEY), txParams, validate({ body: v.reverseSchema }), transactions.reverseTransaction);
router.post('/transactions/:txId/reimbursed', requireRole(...MANAGES_MONEY), txParams, validate({ body: v.reimbursedSchema }), transactions.setReimbursed);

// Approvals inbox (line managers, Finance, Owner — the service checks who can act on each item)
const itemParams = validate({ params: idParam('itemId') });
router.get('/approvals', approvals.getInbox);
router.post('/approvals/bulk-approve', requireRole(...CAN_WRITE), validate({ body: v.bulkApproveSchema }), approvals.bulkApprove);
router.post('/approvals/:itemId/approve', requireRole(...CAN_WRITE), itemParams, validate({ body: v.approveSchema }), approvals.approve);
router.post('/approvals/:itemId/return', requireRole(...CAN_WRITE), itemParams, validate({ body: v.commentSchema }), approvals.returnForChanges);
router.post('/approvals/:itemId/reject', requireRole(...CAN_WRITE), itemParams, validate({ body: v.commentSchema }), approvals.reject);

// Recurring rules and upcoming bills
const ruleParams = validate({ params: idParam('ruleId') });
router.get('/recurring', recurring.listRules);
router.post('/recurring', requireRole(...CAN_WRITE), validate({ body: v.createRecurringSchema }), recurring.createRule);
router.patch('/recurring/:ruleId', requireRole(...CAN_WRITE), ruleParams, validate({ body: v.updateRecurringSchema }), recurring.updateRule);
router.delete('/recurring/:ruleId', requireRole(...CAN_WRITE), ruleParams, recurring.deleteRule);
router.post('/recurring/:ruleId/pause', requireRole(...CAN_WRITE), ruleParams, validate({ body: v.pauseSchema }), recurring.pauseRule);
router.post('/recurring/:ruleId/skip', requireRole(...CAN_WRITE), ruleParams, recurring.skipNext);
router.post('/recurring/:ruleId/submit', requireRole(...CAN_WRITE), ruleParams, recurring.submitRule);
router.post('/recurring/:ruleId/withdraw', requireRole(...CAN_WRITE), ruleParams, recurring.withdrawRule);
router.get('/recurring/:ruleId/timeline', ruleParams, recurring.ruleTimeline);

// Reimbursements (approved out-of-pocket company expenses)
router.get('/reimbursements', validate({ query: v.reimbursementQuery }), reimbursements.listReimbursements);
router.post('/reimbursements/mark', requireRole(...MANAGES_MONEY), validate({ body: v.markReimbursedSchema }), reimbursements.markReimbursed);

// Reports and export
router.get('/reports/summary', validate({ query: v.summaryQuery }), reports.summary);
router.get('/reports/approvals', requireRole(...SEES_EVERYTHING), validate({ query: v.rangeQuery }), reports.approvalsReport);
router.get('/reports/reimbursements', requireRole(...SEES_EVERYTHING), validate({ query: v.reimbursementQuery }), reports.reimbursementsReport);
router.get('/export/transactions.csv', validate({ query: v.exportQuery }), reports.exportTransactionsCsv);

// CSV import (Individual; Company: Finance, Admin, Owner)
router.post('/import/preview', requireRole(...MANAGES_MONEY), validate({ body: v.importSchema }), imports.previewImport);
router.post('/import/commit', requireRole(...MANAGES_MONEY), validate({ body: v.importSchema }), imports.commitImport);

// Members, invites, cost centres (company)
router.get('/members', requireRole(...SEES_EVERYTHING), members.listMembers);
router.patch('/members/:memberId', requireRole(...MANAGES_SETTINGS), validate({ params: idParam('memberId'), body: v.updateMemberSchema }), members.updateMember);
router.delete('/members/:memberId', requireRole(...MANAGES_SETTINGS), validate({ params: idParam('memberId') }), members.removeMember);
router.post('/invites', blockDemo, requireRole(...MANAGES_SETTINGS), validate({ body: v.inviteSchema }), members.createInvite);
router.delete('/invites/:inviteId', requireRole(...MANAGES_SETTINGS), validate({ params: idParam('inviteId') }), members.revokeInvite);
router.get('/cost-centres', members.listCostCentres);
router.post('/cost-centres', requireRole(...MANAGES_SETTINGS), validate({ body: v.createCostCentreSchema }), members.createCostCentre);
router.patch('/cost-centres/:ccId', requireRole(...MANAGES_SETTINGS), validate({ params: idParam('ccId'), body: v.updateCostCentreSchema }), members.updateCostCentre);

// Budgets
const budgetParams = validate({ params: idParam('budgetId') });
router.get('/budgets', budgets.listBudgets);
router.post('/budgets', requireRole(...MANAGES_MONEY), validate({ body: v.createBudgetSchema }), budgets.createBudget);
router.get('/budgets/:budgetId', budgetParams, budgets.getBudget);
router.patch('/budgets/:budgetId', requireRole(...MANAGES_MONEY), budgetParams, validate({ body: v.updateBudgetSchema }), budgets.updateBudget);
router.delete('/budgets/:budgetId', requireRole(...MANAGES_MONEY), budgetParams, budgets.deleteBudget);

// Notifications
router.get('/notifications', validate({ query: v.listNotificationsQuery }), notifications.listNotifications);
router.post('/notifications/read', validate({ body: v.markReadSchema }), notifications.markRead);

export default router;
