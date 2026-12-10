# Expense Tracker — Project Scope

> Status: scope agreed. Confirmed decisions and remaining defaults are listed in **section 20 (Decisions & Assumptions)**. Change them there if needed.
>
> App name: **Expense_Tracker**. Build status: Phase 1 backend (`server/`) and client (`client/`) are built; see section 19.
>
> Currency: **GBP (£)** only. Locale: **en-GB** (dates DD/MM/YYYY, timezone Europe/London by default).

---

## 1. Problem

Many companies and individuals set a budget from their income but are not able to track their expenses against it. They end up overspending their income before the next income comes in.

## 2. Solution

A web app where companies and individuals can:

- Record their income and create budgets from it.
- Track expenses by category, account and period.
- Get notified when spending approaches or exceeds their budget, or exceeds their income.
- (Companies) Route expenses through a two-step approval: **line manager**, then **Finance**.
- See their finances visually: pie chart (spending by category), histogram/bar chart (income vs. expenses over time) and a list of recent transactions.

## 3. Goals & Success Criteria

- A user can register, set an income and budget, and log their first expense in under 2 minutes.
- Adding an expense takes no more than 3 taps or clicks from the dashboard.
- Budget and income alerts are delivered immediately when the transaction that crosses the threshold is saved (or approved, in a Company workspace).
- A visitor can explore the full app through the demo login in one click, without registering.
- The app is fully usable on a phone (mobile-first).

---

## 4. Users & Roles

### Account types
- **Individual:** a personal workspace with one user.
- **Company:** a shared workspace that can have several members.

### Company roles
| Role | Permissions |
|---|---|
| **Owner** | Everything, including deleting the workspace and transferring ownership. |
| **Admin** | Manage members, line-manager assignments, categories, cost centres, budgets, accounts and company settings. View all transactions. |
| **Finance** (Finance Head / Finance team) | **Final approval** of expenses. Manage budgets, accounts and income. View all transactions and reports. |
| **Member** | Submit expenses for approval, edit their own drafts/returned expenses, view their own expenses, budgets and the dashboard. Approves expenses for their direct reports if assigned as a line manager. |
| **Auditor** (Audit / Compliance) | Read-only access to all transactions, approval history, reports and the audit log. Cannot approve or edit. |

Line manager is **not a separate role**: any member can be set as another member's line manager. They then approve that person's expenses at step 1.

### What each role can see (Company)
| Who | Can see |
|---|---|
| **Member** | Their own expenses and spending totals, plus the budgets of their cost centre. No company bank balances or income. |
| **Line manager** (a Member with direct reports) | Everything a Member sees, plus their direct reports' expenses and totals. |
| **Admin, Finance, Auditor, Owner** | Everything in the workspace: all transactions, accounts, balances, income, budgets and reports. |

The API applies these rules on every request; the dashboard, lists and reports only ever show data the user is allowed to see.

### Belonging to more than one workspace
- One login can belong to several workspaces, e.g. a personal workspace and a company workspace, or two companies.
- A **workspace switcher** in the top bar shows every workspace the user belongs to (name, logo, role) and switches between them.
- The last-used workspace opens on login. All data, settings and notifications are per workspace.
- Users can create a new workspace (personal or company) from the switcher.

### Member management (Company)
- Invite members by email (invite link expires after 7 days).
- Assign each member a **line manager** and an optional default cost centre.
- Change a member's role or remove them.
- Removing a member immediately ends their sessions. Their pending approvals are reassigned to their own line manager, or to Finance if they have none.
- **Ownership transfer:** the Owner can transfer ownership to another member (the new Owner must accept). The old Owner becomes an Admin.

### Cost centres (Company)
- Admins can create departments or projects (e.g. Marketing, Operations, Project X).
- Transactions and budgets can be assigned to a cost centre, so spending can be reported per department/project.

---

## 5. Authentication & Accounts

Users must be authenticated before they can access any part of the app other than the landing, login, register and password-reset pages.

### Register
- Fields: first name, last name, email, password, account type (Individual or Company), company name (if Company). Currency is always GBP (£).
- Password rules: minimum 8 characters, checked against common-password lists.
- **Email verification:** a verification link is emailed and must be used before the account is active.

### Login / Logout
- Log in with email and password.
- Log out ends the current session immediately.
- "Log out of all devices" option in profile settings.

### Password reset
- The user requests a reset link by email.
- The link contains a single-use token that expires after 30 minutes.
- The response is the same whether or not the email exists, so accounts can't be discovered.
- All existing sessions end after a successful reset.

### Profile settings
- Name and profile photo
- Timezone and date format (default Europe/London, DD/MM/YYYY)
- Change password
- Notification preferences (see section 10)
- Delete account. If the user is the **Owner of a Company workspace**, they must transfer ownership to another member first (or delete the workspace). Deletion is blocked until then.

---

## 6. Core Features

### 6.1 Accounts (Wallets)
- On registration (and when any new workspace is created), the app creates one account called **"Main account"** with a £0 opening balance. A casual user never needs to set up anything else.
- Users who want more can add Cash, Bank, Card or Savings accounts from the Accounts page whenever they like.
- Each account has a name, type and opening balance (in £).
- On the Add expense / Add income form, the account field **defaults to the last account used** and is tucked out of the way. It is hidden completely while the workspace has only one account. This keeps adding an expense to 3 taps.
- **Total balance** = the sum of all account balances.
- **Transfers** between accounts move money without counting as income or expense.

### 6.2 Income
- Fields: amount, date, source/category (e.g. Salary, Sales, Freelance), account, note.
- Can be one-off or recurring.
- **Company:** only **Finance, Admin and Owner** can record income. Income is recorded immediately, with **no approval needed**. Every income change is recorded in the audit log.

### 6.3 Expenses
- Fields: amount, date, category, account, payment method, note, tags, cost centre (Company), **paid by** (Company), optional receipt image.
- **Paid by** (Company only):
  - **Company:** paid with a company card or account. The Member doesn't choose the account; **Finance assigns the company account** when giving final approval.
  - **Personal (to be reimbursed):** the member paid with their own money. No company account is selected; the expense is marked "To be reimbursed" once approved. Paying the money back happens outside the app; Finance can mark it **Reimbursed** with a date.
- Can be one-off or recurring.
- **Individual workspace:** edit and delete at any time (with confirmation and a short "undo" toast).
- **Company workspace:** expenses go through the approval workflow (6.8). The submitter can edit or delete only **Draft** and **Returned** expenses. Expenses that are pending can be withdrawn back to Draft. Approved expenses are locked and can only be corrected by a Finance **reversal entry**.

### 6.4 Categories
- A default set is created on registration: Food & Groceries, Transport, Rent/Housing, Utilities, Health, Entertainment, Shopping, Education, Salaries (company), Office/Operations (company), Other.
- Users can add, rename, recolour, set an icon for, and archive categories.
- Optional subcategories (e.g. Transport → Fuel, Ride-hailing).
- Archived categories keep their history but can't be used for new transactions.

### 6.5 Recurring Transactions
- Frequency: **daily, weekly, monthly or yearly**.
- Start date, optional end date or number of occurrences.
- On the due date the transaction is **posted automatically** and the user is notified.
- Company: a recurring expense is approved **once**, when the rule is created (same two-step workflow). Its occurrences then post automatically as approved. Changing the amount or category of an approved rule sends it back for approval.
- Users can pause, skip one occurrence, edit future occurrences, or stop the series.
- An "Upcoming bills" list shows the next 30 days of recurring expenses.

### 6.6 Budgets
- Period: **daily, weekly, monthly or yearly**.
- One **overall budget** per period, plus optional **per-category** and **per-cost-centre** budgets.
- Budget is suggested from recorded income but can be set manually.
- Shows amount spent, amount remaining and percentage used.
- Optional **rollover**: unspent budget carries into the next period.

### 6.7 Search & Filters
- Filter transactions by date range, type (income/expense/transfer), category, account, cost centre, tag and amount range.
- Free-text search on notes.
- Sort by date or amount.
- Company: also filter by approval status and submitter.

### 6.8 Expense Approval Workflow (Company)

The most common approach in UK companies: the **line manager** confirms the expense is genuine and business-related, then **Finance** (Finance Head or Finance team) gives final approval and checks it against budget and policy. Audit/Compliance **reviews** afterwards but does not approve; they get read-only access (Auditor role).

#### Flow
```
Draft → Submitted → Line manager approved → Finance approved ✔
                ↘ Rejected ✖ / Returned for changes ↺ (at either step)
```

| Status | Meaning |
|---|---|
| **Draft** | Saved but not submitted. Only the submitter can see it. |
| **Pending manager** | Waiting for the submitter's line manager. |
| **Pending finance** | Line manager approved; waiting for Finance. |
| **Approved** | Final approval given. Counts towards actual spending and budgets. |
| **Returned** | Sent back with a comment; the submitter can edit and resubmit. |
| **Rejected** | Declined with a reason. Final. |

#### Rules
- A **reason/comment is required** when rejecting or returning an expense.
- **Resubmitting a returned expense:**
  - If the **amount changed**, it goes back to **step 1 (line manager)**, even if Finance returned it.
  - If the amount didn't change (e.g. only a receipt or note was added), it goes back to **whoever returned it**. If Finance returned it, the line manager's earlier approval still stands.
- **No self-approval:** nobody can approve their own expense at any step.
- If the submitter has **no line manager** (e.g. a director), step 1 is skipped and it goes straight to Finance.
- If the submitter **is in Finance**, final approval must come from a different Finance user, or the Owner.
- Expenses submitted by the Owner go to Finance for approval.
- Optional **auto-approve limit** (set by Admin, default off): expenses at or below e.g. £25 skip the line-manager step but still go to Finance.
- A **receipt is required** for expenses above a configurable amount (default £25).
- **Reminders:** approvers get a reminder if an item has been pending for 3 working days.
- Every action (submit, approve, return, reject) is stored with who, when and the comment, and shown as a timeline on the expense.
- Approvers see an **Approvals inbox** with bulk approve for items that need no comment.

#### Effect on budgets and the dashboard
- **Approved** expenses count as spent.
- **Pending** expenses are shown separately as "Committed / awaiting approval", so managers can see what's coming.
- Finance sees the budget impact (budget remaining after this expense) on the approval screen.
- For expenses **paid by Company**, Finance must pick the company account it was paid from before final approval. Members never see or choose company accounts.

#### Individual workspaces
- No approval workflow. Expenses are recorded immediately.

---

## 7. Dashboard

### Header
- "Welcome, {first name}" with the workspace name underneath (company name, or "Personal").
- Workspace switcher (see section 4).
- Period selector: this week, this month, this year or a custom range.

In a Company workspace, every card, chart and list shows only what the user's role allows (see "What each role can see" in section 4). For example, a Member's "Total expenses" is their own spending, and they don't see "Total balance" or "Total income".

### Summary cards
- Total balance
- Total income (selected period)
- Total expenses (selected period)
- Monthly recurring expenses
- Budget remaining
- (Company) Awaiting approval: count and total £ of pending expenses. Approvers also see "Waiting for you".
- (Company, Finance) To be reimbursed: total £ of approved personal expenses not yet marked Reimbursed.

### Budget gauge
- A gauge card showing the **percentage of budget spent**, coloured green (< 80%), amber (80–99%) and red (≥ 100%).

### Charts
- **Pie/donut chart:** expenses by category.
- **Histogram/bar chart:** income vs. expenses over time (by day, week or month).
- **Line chart:** month-over-month spending trend.
- Charts show text labels and values, not colour alone.

### Lists
- Recent transactions (last 10) with a "View all" link.
- Upcoming recurring bills (next 7 days).
- Category budgets with progress bars.

### Quick actions
- **Add expense** button (also a floating action button on mobile).
- **Add income** button.

### Empty state & onboarding
- New users get a short setup flow: **set your current balance** (optional; fills in the Main account's opening balance) → add income → set a budget → add a first expense.
- Each empty card explains what will appear and links to the action that fills it.

---

## 8. Reports & Export

- Monthly and yearly summary reports: income, expenses, net savings, top categories, cost centres (Company) and budget performance.
- (Company) Approval report: pending, approved, returned and rejected expenses by person, approver and cost centre, plus average approval time. Available to Finance and Auditor roles.
- (Company) Reimbursement report: approved personal expenses, grouped by member, showing reimbursed vs. outstanding.
- Export transactions to **CSV**.
- Export a report to **PDF** (using `@react-pdf/renderer`).
- **Import** transactions from a CSV bank statement, with a column-mapping step and a preview before saving.

---

## 9. Receipts

- Attach a receipt photo or PDF to an expense (taken with the phone camera or uploaded).
- Files are stored privately in Cloudinary (see section 16).
- Thumbnails are shown in the transaction details.

---

## 10. Notifications

### Channels
- **In-app** notification centre (bell icon with unread count).
- **Email**, sent through **Resend**. Account emails (verification, password reset, invites) are always sent and can't be turned off.

### Triggers
| Trigger | Default |
|---|---|
| Budget reaches 80% | On |
| Budget reaches 100% (overspent) | On |
| Total expenses reach 90% of total income for the period | On |
| Total expenses exceed total income for the period | On |
| Expense submitted and waiting for your approval | On |
| Your expense was approved, returned or rejected | On |
| Your personal expense was marked Reimbursed | On |
| Ownership transfer requested | Always on |
| Approval pending for 3+ working days (reminder) | On |
| Recurring bill due in 3 days | On |
| Recurring transaction posted | In-app only |
| Single expense above a user-set amount | Off |
| Weekly spending summary | Email, on |
| New member joined (Company) | Admins only |

- Each trigger can be turned on/off per channel in profile settings.
- An alert for the same budget and threshold is sent only once per period.

### Why alerts use both budget and income
- **Budget alerts** warn early, against the plan the user set (80% and 100%).
- **Income alerts** catch the core problem from section 1: spending more than has come in, even when no budget is set or the budget was set too high.
- In a Company workspace, budget and income alerts go to Admins and Finance, and category/cost-centre budget alerts also go to the relevant line managers. They are based on **approved** spending.

---

## 11. Settings

### Themes
- **Dark** (the default for everyone), **Light** and **Ocean** themes, plus "Follow system". Switched from the top bar or Settings; saved per device.
- Accent colour choice: e.g. Blue, Green, Purple, Orange (later; the design uses a lime accent).

### Workspace / Company settings (Owner & Admin)
- Company name and logo
- Company accent colour
- Timezone (default Europe/London)
- Approval settings: auto-approve limit, receipt-required amount, reminder delay
- Line-manager assignments
- Start day of the week and start day of the financial month (e.g. the 25th for salary cycles)
- Cost centres (departments/projects)
- Transfer ownership / delete workspace (Owner only)

---

## 12. Demo Mode

A **"Try the demo"** button on the landing and login pages signs the visitor straight into a demo company workspace. No registration or email verification is needed.

### Demo workspace
- A company called e.g. **"Northwind Studio Ltd"** with 3 cost centres (Marketing, Operations, Product), 4 accounts, ~6 months of realistic £ transactions, budgets (some near or over the limit, so alerts show), recurring bills, receipts, and expenses at every approval status.
- Also a small **personal demo workspace**, reachable through the workspace switcher.

### Role switcher
- A banner across the top says **"You're viewing a demo"** and has a role switcher:
  - **Member:** sees their own expenses; can submit a new one.
  - **Line manager:** has expenses waiting in the Approvals inbox.
  - **Finance:** sees the whole company, gives final approval, marks reimbursements.
- Switching role signs in as the matching demo user instantly, so a visitor can follow one expense from submission to final approval.

### Rules
- Each visitor gets their **own copy** of the demo data, created on first click, so visitors don't see each other's changes. Copies are deleted after 24 hours (TTL index).
- Demo users **can't** change email or password, invite real people, send emails (notifications are in-app only) or delete the workspace.
- Demo logins are rate-limited per IP.
- The seed data lives in `server/src/services/demoCompany.service.js` (company) and `demo.service.js` (personal). The visitor starts as Finance (Jordan) and can switch to Line manager (Priya) or Member (Tom).

---

## 13. Pages & Screens

| Page | Route | Who can access |
|---|---|---|
| Landing | `/` | Everyone (signed-in visitors see "Open dashboard") |
| Login | `/login` | Everyone |
| Register | `/register` | Everyone |
| Check your email | `/check-email` | After registering, or signing in before verifying (resend link, 60-second cooldown) |
| Verify email | `/verify-email` | Everyone (from email link) |
| Forgot password | `/forgot-password` | Everyone |
| Reset password | `/reset-password` | Everyone (from email link) |
| Accept invite | `/invite/:token` | Invited people |
| Onboarding | `/onboarding` | New users |
| Dashboard | `/dashboard` | All signed-in users (content depends on role) |
| Transactions list | `/transactions` | All (filtered by role) |
| Add / Edit expense | `/transactions/new`, `/transactions/:id/edit` | All except Auditor |
| Add / Edit income | `/income/new`, `/income/:id/edit` | Individual; Company: Finance, Admin, Owner |
| Transaction details | `/transactions/:id` | All (filtered by role); shows receipt and approval timeline |
| Transfer | `/transfers/new` | Individual; Company: Finance, Admin, Owner |
| Accounts | `/accounts` | Individual; Company: Finance, Admin, Owner, Auditor (view) |
| Categories | `/categories` | Individual; Company: Admin, Owner |
| Budgets | `/budgets` | All (Members see their cost centre); edit: Finance, Admin, Owner |
| Recurring & upcoming bills | `/recurring` | All (filtered by role) |
| Approvals inbox | `/approvals` | Line managers, Finance, Owner |
| Reimbursements | `/reimbursements` | Finance, Owner, Auditor (view) |
| Reports | `/reports` | All (filtered by role); approval & reimbursement reports: Finance, Auditor, Owner |
| Import CSV | `/import` | Individual; Company: Finance, Admin, Owner |
| Notifications | `/notifications` | All |
| Members | `/settings/members` | Admin, Owner |
| Cost centres | `/settings/cost-centres` | Admin, Owner |
| Workspace settings | `/settings/workspace` | Admin, Owner |
| Audit log | `/settings/audit-log` | Admin, Owner, Auditor |
| Profile & preferences | `/settings/profile` | All |
| Not found / No access | `*`, `/403` | Everyone |

Shared layout: top bar (workspace switcher, notifications bell, profile menu), side navigation on desktop, bottom navigation + floating "Add expense" button on mobile.

---

## 14. Data Model (MongoDB collections)

All money is stored as **integers in pence** (e.g. £12.50 = 1250) to avoid floating-point errors, and displayed with `Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })`. Every document that belongs to a workspace has a `workspaceId`, and every query is filtered by it.

**users**
- _id, firstName, lastName, email (unique), passwordHash, emailVerifiedAt, avatarUrl, timezone, dateFormat, notificationPrefs, lastWorkspaceId, isDemo, demoExpiresAt (TTL index), createdAt, updatedAt

**workspaces**
- _id, name, type (individual | company), logoUrl, timezone, accentColor, weekStartDay, monthStartDay, ownerId, pendingOwnerId, approvalSettings { autoApproveLimit, receiptRequiredAbove, reminderDays }, isDemo, demoExpiresAt (TTL index), createdAt

**memberships**
- _id, workspaceId, userId, role (owner | admin | finance | member | auditor), lineManagerId (userId), defaultCostCentreId, createdAt

**invites**
- _id, workspaceId, email, role, tokenHash, expiresAt, acceptedAt

**accounts**
- _id, workspaceId, name, type (cash | bank | card | savings | other), openingBalance, isDefault, archived

(`transactions.accountId` is empty for Personal company expenses, and for Company-paid expenses until Finance assigns it at final approval. `memberships` also stores `lastAccountId` for the form default.)

**categories**
- _id, workspaceId, name, type (income | expense), parentId, color, icon, archived

**costCentres** (Company)
- _id, workspaceId, name, archived

**transactions**
- _id, workspaceId, createdBy, type (income | expense | transfer), amount (pence), date, accountId, toAccountId (transfers), categoryId, costCentreId, paymentMethod, note, tags[], receipt { publicId, format }, recurringRuleId, paidBy (company | personal), reimbursedAt, reimbursedBy, reversalOf (transactionId of the expense being corrected), status (draft | pending_manager | pending_finance | approved | returned | rejected; individuals always `approved`), currentApproverId, returnedAtStep (manager | finance), submittedAt, approvedAt, createdAt, updatedAt, deletedAt

**approvals** (one document per action, forms the timeline)
- _id, workspaceId, transactionId or recurringRuleId, step (manager | finance), action (submit | approve | return | reject), actorId, comment, createdAt

**recurringRules**
- _id, workspaceId, template (same fields as a transaction), frequency (daily | weekly | monthly | yearly), interval, startDate, endDate, nextRunAt, paused, status (pending_manager | pending_finance | approved | returned | rejected)

**budgets**
- _id, workspaceId, categoryId (null = overall), costCentreId, period (daily | weekly | monthly | yearly), amount, rollover, startDate

**notifications**
- _id, workspaceId, userId, type, title, body, link, readAt, createdAt

**alertLog** (prevents duplicate alerts)
- _id, workspaceId, budgetId, threshold, periodStart

**auditLog** (Company)
- _id, workspaceId, userId, action, entity, entityId, before, after, createdAt

**sessions**
- _id (session ID), userId, userAgent, ip, expiresAt (TTL index)

**authTokens** (email verification & password reset)
- _id, userId, type (verify_email | reset_password), tokenHash, expiresAt (TTL index), usedAt

**rateLimits**
- _id (key, e.g. `login:{ip}`), count, expiresAt (TTL index)

### Key indexes
- `transactions`: { workspaceId, date }, { workspaceId, categoryId, date }, { workspaceId, status, currentApproverId }
- `transactions`: { workspaceId, paidBy, reimbursedAt } (reimbursements list)
- `approvals`: { transactionId, createdAt }
- `memberships`: { workspaceId, userId } unique, { workspaceId, lineManagerId }, { userId }
- `users`: { email } unique

Demo data has `isDemo: true` and a `demoExpiresAt` date; a TTL index removes demo users and workspaces, and the daily cron job removes their related documents.

---

## 15. API Endpoints (outline)

All routes are under `/api`, return JSON, and (except auth and demo) require a session. Workspace routes are under `/api/w/:workspaceId/…`; the server checks membership and role on every call.

### Auth & account
| Method | Route | Purpose |
|---|---|---|
| POST | `/auth/register` | Create user (+ first workspace), send verification email |
| POST | `/auth/verify-email` | Confirm email with token |
| POST | `/auth/resend-verification` | Send a new verification email |
| POST | `/auth/login` | Start session |
| POST | `/auth/logout` | End current session |
| POST | `/auth/logout-all` | End all sessions |
| POST | `/auth/forgot-password` | Email a reset link |
| POST | `/auth/reset-password` | Set new password with token |
| GET | `/me` | Current user + list of workspaces |
| PATCH | `/me` | Update profile & preferences |
| POST | `/me/password` | Change password |
| DELETE | `/me` | Delete account (blocked if Owner of a company) |
| POST | `/demo/start` | Create a demo copy and sign in |
| POST | `/demo/switch-role` | Switch demo role (Member / Line manager / Finance) |

### Workspaces & members
| Method | Route | Purpose |
|---|---|---|
| POST | `/workspaces` | Create a workspace |
| GET / PATCH / DELETE | `/w/:id` | Workspace details, settings, delete (Owner) |
| POST | `/w/:id/transfer-ownership` | Request transfer to a member |
| POST | `/w/:id/transfer-ownership/accept` | New Owner accepts |
| GET | `/w/:id/members` | List members |
| PATCH / DELETE | `/w/:id/members/:memberId` | Change role, line manager, cost centre / remove |
| POST | `/w/:id/invites` | Invite by email |
| POST | `/invites/:token/accept` | Accept invite |
| GET / POST / PATCH | `/w/:id/cost-centres[/:ccId]` | Manage cost centres |

### Money
| Method | Route | Purpose |
|---|---|---|
| GET / POST / PATCH | `/w/:id/accounts[/:accId]` | Manage accounts |
| GET / POST / PATCH | `/w/:id/categories[/:catId]` | Manage categories |
| GET | `/w/:id/transactions` | List with filters, search, sort, pagination |
| POST | `/w/:id/transactions` | Create expense, income or transfer |
| GET / PATCH / DELETE | `/w/:id/transactions/:txId` | View, edit, delete (rules in 6.3) |
| POST | `/w/:id/transactions/:txId/reverse` | Finance reversal entry |
| POST | `/w/:id/transactions/:txId/reimbursed` | Finance marks a personal expense reimbursed |
| GET / POST / PATCH / DELETE | `/w/:id/recurring[/:ruleId]` | Manage recurring rules |
| POST | `/w/:id/recurring/:ruleId/pause`, `/skip` | Pause or skip next occurrence |
| GET / POST / PATCH / DELETE | `/w/:id/budgets[/:budgetId]` | Manage budgets (with spent/remaining) |

### Approvals
| Method | Route | Purpose |
|---|---|---|
| POST | `/w/:id/transactions/:txId/submit` | Submit or resubmit for approval |
| POST | `/w/:id/transactions/:txId/withdraw` | Withdraw a pending expense back to Draft |
| GET | `/w/:id/approvals` | Approvals inbox for the current user |
| POST | `/w/:id/approvals/:txId/approve` | Approve current step |
| POST | `/w/:id/approvals/:txId/return` | Return with comment |
| POST | `/w/:id/approvals/:txId/reject` | Reject with reason |
| POST | `/w/:id/approvals/bulk-approve` | Approve several items |
| GET | `/w/:id/transactions/:txId/timeline` | Approval history |

### Dashboard, reports & files
| Method | Route | Purpose |
|---|---|---|
| GET | `/w/:id/dashboard?from=&to=` | All dashboard cards & chart data (role-filtered) |
| GET | `/w/:id/reports/summary` | Monthly/yearly summary |
| GET | `/w/:id/reports/approvals` | Approval report |
| GET | `/w/:id/reports/reimbursements` | Reimbursement report |
| GET | `/w/:id/export/transactions.csv` | CSV export |
| POST | `/w/:id/import/preview`, `/w/:id/import/commit` | CSV import |
| POST | `/w/:id/uploads/signature` | Cloudinary upload signature |
| GET | `/w/:id/uploads/:publicId/url` | Signed, expiring view URL |
| GET | `/w/:id/notifications` | List notifications |
| POST | `/w/:id/notifications/read` | Mark as read |
| GET | `/w/:id/audit-log` | Audit log |

### Scheduled jobs (Vercel Cron, protected by a secret header)
| Method | Route | Purpose |
|---|---|---|
| POST | `/cron/daily` | Post recurring transactions, approval reminders, upcoming-bill alerts, demo clean-up; weekly summary on Mondays |

---

## 16. Security

- Passwords hashed with **bcrypt**.
- Sessions are an **httpOnly, Secure, SameSite=Lax cookie** holding a session ID stored in the `sessions` collection. Storing sessions in the database means logout and member removal take effect immediately.
- Every API route checks that the user is logged in, has the right role, and **belongs to the workspace** that owns the data they're requesting.
- **Zod** validates every request body and query.
- HTTPS only (Vercel provides it).
- **Rate limiting** on login, register, forgot-password and reset-password. It is stored in **MongoDB** (`rateLimits` collection with a TTL index), because in-memory rate limiting doesn't work on serverless functions.
- Email-verification, reset and invite tokens are stored **hashed**, expire, and work only once.
- **Cloudinary:** receipts, logos and profile photos use **authenticated/private delivery**. They can only be viewed through **signed, expiring URLs** that the API issues to authorised users.
- Uploads go **directly from the browser to Cloudinary** using a signature from the API. This keeps files out of the Vercel function, which has a ~4.5 MB request limit.
- CSRF protection for state-changing requests (SameSite cookie + origin check).
- Security headers via **helmet**.
- Company changes are recorded in the `auditLog`.
- Approval actions are checked on the server: the API confirms the user is the current approver for that step and is not the submitter. The UI hiding a button is not enough.
- Approved expenses are locked. Corrections are made by a Finance reversal entry, so the history can't be changed.
- **Role-based visibility** (section 4) is enforced in the database query itself (e.g. Members' queries always include `createdBy = me`), not by filtering results afterwards.
- Demo users are blocked from account changes and email sending on the server.

---

## 17. Tech Stack

| Layer | Choice |
|---|---|
| Frontend | **React 19 (JavaScript)** + **Vite 8**, **React Router 7**, **Tailwind CSS v4**, **Sonner** for toasts, **lucide-react** icons |
| Design | Design export (`client/Pennywise App.dc.html`): Geist / Geist Mono fonts, lime `#d4f25a` accent, dark panels, rounded cards; Light, Dark and Ocean themes |
| Charts | **Recharts** |
| Forms | **React Hook Form** + Zod |
| Data fetching | **Axios** + **TanStack Query** (caching and refetching) |
| Backend | **Node.js 22 + Express 5 (JavaScript, ES modules)**, deployed as Vercel serverless functions |
| Dev setup | Vite (`:5173`) proxies `/api` to Express (`:8000`), so the browser sees one origin and the session cookie works without CORS. Production keeps the app and API on the same domain. |
| Validation | **Zod** (shared schemas between frontend and backend) |
| Database | **MongoDB Atlas** with **Mongoose** |
| Files | **Cloudinary** (private delivery, signed uploads) |
| Email | **Resend**, needed from **Phase 1** (verification and password-reset emails), with **React Email** for templates |
| PDF | **@react-pdf/renderer** |
| Scheduled jobs | **Vercel Cron** (recurring transactions, budget alerts, weekly summary) |
| Testing | **Vitest** (unit), **Supertest** (API), **Playwright** (end-to-end) |

### Responsive design & PWA
- **Mobile-first** responsive design, because most expenses are logged on the go.
- Installable as a **PWA** (home-screen icon, fast loading).
- The phone camera can be used to capture receipts (requires HTTPS).

### Hosting plan
- Build and demo on Vercel's free **Hobby** plan and MongoDB Atlas's free tier, which cover portfolio and learning use.
- Hobby cron jobs run **once per day**, so recurring transactions and the weekly summary are processed daily. Budget alerts are also checked whenever a transaction is saved, so they arrive immediately.
- If a real company uses the app in production, move to Vercel **Pro**, because Hobby is limited to non-commercial use. The code doesn't need to change.
- Resend's free tier covers development and demo use. Until a domain is verified, it can only send to your own address, so **verify a sending domain** before inviting real testers.

### Database connection on Vercel
Serverless functions start and stop constantly. If every request opens a new MongoDB connection, the free Atlas tier (M0, limit ~500 connections) runs out and requests start failing.

- **Reuse one connection per function instance:** keep the Mongoose connection in a module-level (global) variable and connect only if it isn't already connected. Warm requests reuse it.
- **Keep the pool small:** `maxPoolSize: 5`, because many instances may run at once.
- **Fail fast:** `serverSelectionTimeoutMS: 5000`, so a database problem returns a clear error instead of hanging until Vercel's timeout.
- **Turn off auto-indexing in production** (`autoIndex: false`); create indexes with a one-off script instead, so cold starts stay fast.
- **Region:** put the Atlas cluster and the Vercel functions in the same region (e.g. London / `eu-west-2`, or the nearest available), to keep each query quick.
- Atlas **Network Access** must allow Vercel's changing IPs (`0.0.0.0/0` on the free tier), so use a strong database password and keep the connection string only in Vercel environment variables.

```ts
// server/db.ts
import mongoose from 'mongoose';

let cached = (global as any).mongoose ?? { conn: null, promise: null };
(global as any).mongoose = cached;

export async function connectDB() {
  if (cached.conn) return cached.conn;
  cached.promise ??= mongoose.connect(process.env.MONGODB_URI!, {
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 5000,
    autoIndex: process.env.NODE_ENV !== 'production',
  });
  cached.conn = await cached.promise;
  return cached.conn;
}
```

---

## 18. Non-Functional Requirements

- **Performance:** dashboard loads in under 2 seconds on a 4G connection.
- **Accessibility:** WCAG 2.1 AA — keyboard navigation, visible focus, sufficient contrast, charts with text alternatives.
- **Reliability:** daily MongoDB Atlas backups.
- **Localisation:** GBP (£) and en-GB formatting throughout; dates follow the user's date-format setting.
- **States:** every screen has loading, empty and error states.

---

## 19. Release Phases

### Phase 1 — MVP
> **Status (29/11/2026): built.** API (`server/`) and client (`client/`) done and tested end to end in a browser. Not yet done: Resend API key (emails print to the terminal for now), React Email templates. The landing page is built.
- Email service set up (**Resend** + React Email templates)
- Register, email verification, login/logout, password reset
- Individual workspaces and the workspace switcher
- Demo login (personal demo workspace)
- Accounts, categories, income and expenses (CRUD)
- Overall and per-category budgets
- Dashboard with summary cards, gauge, pie chart, bar chart and recent transactions
- In-app budget and income alerts
- Light/dark theme (plus Ocean)

### Phase 2
> **Status (29/11/2026): built.** ✅ = done.
- ✅ Recurring transactions (auto-posted) and upcoming bills
- ✅ Email notifications (per-channel preferences), upcoming-bill alerts and the Monday weekly summary · needs `RESEND_API_KEY` to actually send
- ✅ Receipts: photo (phone camera) or PDF, thumbnails, signed URLs · stored privately in Cloudinary (keys set 29/11/2026; MongoDB storage is the fallback without keys)
- ✅ Search and filters
- ✅ CSV export · PDF via the browser's Print → Save as PDF (@react-pdf/renderer not used yet)
- ✅ PWA: installable, offline app shell, app shortcuts

### Phase 3
> **Status (29/11/2026): built.** ✅ = done.
- ✅ Company workspaces: members, roles, role-based visibility, line managers, invites, cost centres, ownership transfer, audit log
- ✅ Two-step expense approval (line manager → Finance), approvals inbox, approval report, reminders, receipt rule
- ✅ Paid by Company / Personal, reimbursement tracking and report
- ✅ Finance reversal entries for approved expenses
- ✅ Company demo workspace with the Member / Line manager / Finance role switcher
- ✅ CSV import
- ✅ Budget rollover (and daily budgets)
- ✅ Settings: profile photo, timezone, notification preferences, delete account, delete workspace, company logo, accent colour · onboarding page · 403 page
- ✅ Deployment setup: `vercel.json` (with the daily cron), `api/index.js`, `DEPLOY.md`
- ✅ Transactions filters (date range, amount range, account, tag, cost centre, submitter, only mine) and the dashboard custom date range
- ✅ Automated tests (Vitest, Supertest, Playwright) and GitHub Actions CI

### Out of scope
- Currencies other than GBP
- Paying out employee reimbursements (the app records approval and the "Reimbursed" date only)
- Approval delegation (e.g. while a manager is on holiday) — possible later addition
- Automatic bank syncing (open-banking APIs)
- Investment and crypto tracking
- Tax filing
- Native mobile apps
- Payroll and HR features

---

## 20. Decisions & Assumptions

### Confirmed
| # | Topic | Decision |
|---|---|---|
| 1 | Company accounts | Multi-user with roles (Owner, Admin, Finance, Member, Auditor), line managers and cost centres. |
| 2 | Expense approval | Two steps: **line manager**, then **Finance (Finance Head)** for final approval. Audit/Compliance gets read-only review access. |
| 3 | Currency | **GBP (£)** only. |
| 4 | Recurring expenses | Posted automatically on the due date (Company: approved once when the rule is created). |
| 5 | Alerts | Fire against **both** budget (80%, 100%) and income (90%, 100%). In-app and email. |
| 6 | Purpose | Portfolio/learning project first, built so it can be used by real users later. |
| 7 | Receipts | Required for Company expenses over £25 (configurable by Admin). |
| 8 | Auto-approve | Off by default: small expenses can't skip the line-manager step unless an Admin switches it on. |
| 9 | Visibility | Members see their own spending plus their cost centre's budgets; line managers also see direct reports' expenses; Admin, Finance, Auditor and Owner see everything. |
| 10 | Paid by | Company expenses record **Company** or **Personal (to be reimbursed)**. |
| 11 | Resubmission | Amount changed → back to line manager; otherwise → back to whoever returned it. |
| 12 | Workspaces | One login can belong to several workspaces, with a workspace switcher. |
| 13 | Company income | Recorded only by Finance, Admin and Owner, with no approval. |
| 14 | Owner leaving | The Owner must transfer ownership (or delete the workspace) before deleting their account. |
| 15 | Email | Resend set up in Phase 1. |
| 16 | Demo | "Try the demo" button, company demo with Member / Line manager / Finance switcher; each visitor gets their own copy. |
| 17 | CI | GitHub Actions to be added later, when the repository is created. |
| 18 | Database connection | One cached MongoDB connection per Vercel function instance, reused across requests (`maxPoolSize: 5`, 5-second timeout, no auto-indexing in production). See section 17. |
| 19 | Database | MongoDB Atlas + Mongoose. |
| 20 | Approval reminders | Sent after 3 working days pending (configurable by Admin). |
| 21 | Receipt storage | Stored privately in Cloudinary. Introduced in Phase 2 (optional for individuals), so it's ready before Phase 3 makes receipts required for Company expenses over £25. |
| 22 | Accounts/wallets | Every workspace starts with one "Main account" (£0); more accounts optional. The account field defaults to the last one used and is hidden while there's only one. Company Members never choose an account; Finance assigns it. |
| 23 | Name & design | The app is called **Expense_Tracker** (renamed from Pennywise on 29/11/2026) and follows the design export `client/Pennywise App.dc.html`. |
| 24 | Language | Both client and server are **JavaScript** (ES modules), not TypeScript. |
| 25 | Email verification | By **link** (`/verify-email?token=…`, valid 24 hours, works once), not a 6-digit code as the design mock shows. Password-reset links last 30 minutes. |
| 26 | Dev emails | Without a Resend key, the API returns the token in a `dev` field (never in production) and the client shows the link on screen. |
| 27 | No one else to approve | If a company has no other Finance user or Owner who could give final approval (e.g. a one-person company), the expense is approved automatically and the timeline records why. |
| 28 | Recurring catch-up | Due occurrences post from the daily cron and also whenever the dashboard or recurring page loads. A past start date posts the missed occurrences at once. Resuming a paused rule continues from the next future date (missed dates aren't posted). |
| 29 | Invites | Accepting needs the person signed in with the invited email. A newer invite to the same email replaces the old one. |
| 30 | Receipt rule | Enforced: a company expense above the limit (default £25) can't be submitted without a receipt; drafts are allowed. |
| 31 | Approved company expenses | Locked for everyone. Finance, Admin or the Owner correct them with a reversal entry (full or partial), which keeps the original for the audit trail. |
| 32 | Reports PDF | Reports print cleanly through the browser's Print → Save as PDF; @react-pdf/renderer is still planned. |
| 33 | Default theme | Dark is the default for everyone; people can switch in the top bar or Settings. |
| 34 | File storage | Cloudinary (private, signed URLs) when its keys are set; otherwise files are stored in MongoDB (4 MB each), which suits development and the demo. |
| 35 | Accent colour | Chosen per workspace (Lime, Sky, Violet, Orange, Mint, Pink) by the Owner or an Admin; applies to everyone in it. |
| 36 | Rollover | Carries unspent budget forward period by period, from the budget's start date, looking back at most 12 periods. |
| 37 | Emails | Every notification type can be on/off per channel; the weekly summary goes out with the Monday cron run (06:00 UTC). Demo users never get email. |
| 38 | Hosting | One Vercel project: `client/dist` at `/`, `api/index.js` for `/api`, a daily cron at 06:00 UTC (`vercel.json`, `DEPLOY.md`). |

Decisions 1–26 are confirmed. 27–38 were made while building; change them here if you disagree.
