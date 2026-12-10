# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project status

Expense Tracker web app (shown to users as "Expense_Tracker") for individuals and companies (UK, GBP only). The **backend API is in `server/`** and the **React client in `client/`**; there is no linter; the folder is a git repo (GitHub: Onyekachukwu-aniakor/ai_expense_tracker, branch main) with automated tests and CI (see Testing). `project-scope.md` is the source of truth for features, business rules, roles, the data model (§14), API endpoints (§15), pages and routes (§13) and the build phases (§19). Read the relevant section before implementing a feature. If code and scope disagree, ask rather than guess. Section 20 lists the confirmed decisions.

Built so far (§19 has the detail): Phases 1–3 essentially complete: auth, workspaces, accounts, categories, transactions, budgets (daily–yearly, rollover), dashboard, alerts, recurring + upcoming bills, receipts, CSV export/import, reports, email + in-app notifications with per-channel preferences and the Monday weekly summary, PWA, company members/roles/invites/line managers/cost centres, two-step approvals, reimbursements, Finance reversal entries, ownership transfer, audit log, the company demo with the role switcher, onboarding and a 403 page. **Deployed:** https://ai-expense-tracker-mu-pied.vercel.app (Vercel project `ai-expense-tracker`; `vercel.json`, `api/index.js`, `.vercelignore`, see `DEPLOY.md`). Production uses the same Atlas database as local dev unless `MONGODB_URI` is changed in Vercel. **Not built:** @react-pdf export (reports use the browser's Print → PDF) and React Email templates (emails are plain HTML). **Cloudinary is active** (keys in `server/.env`; files are private, signed URLs). **Not activated:** Resend (`RESEND_API_KEY`), so emails print to the terminal. Every record is workspace-scoped.

## Server (`server/`)

```
npm run dev          # http://localhost:8000/api; watches only src/ and index.js (see note below)
npm start            # same without watch
npm run db:indexes   # syncIndexes() for every model (production has autoIndex off)
```

The project lives in a OneDrive-synced folder. OneDrive touches files while syncing, so a plain `node --watch` (which also watches `node_modules`) restarts in a loop and ends at "Failed running". Keep `--watch-path` limited to source paths.

Config is `server/.env` (copy `.env.example`), validated by Zod in `src/config/env.js`, which exits on bad values. `MONGODB_URI` is the user's MongoDB Atlas string (local MongoDB 8.2 also works). Without `RESEND_API_KEY`, emails are printed to the terminal and auth responses include a `dev.token` field for verify/reset tokens (never in production). The API is tested manually with `server/postman/Expense-Tracker.postman_collection.json`: Postman's cookie jar keeps the `sid` session cookie, and test scripts save ids and tokens into collection variables.

**Both server and client are JavaScript (ES modules), not TypeScript** (scope §17 and decision 24).

Request flow: `index.js` (local only: dotenv, `connectDB`, listen) → `src/app.js` (helmet, JSON, cookies, `originCheck`, `connectDB` on every request, `/api`) → `src/routes/index.js` → `routes/*.routes.js` → `controllers/` → `services/`. Everything under `/api/w/:workspaceId` goes through `workspace.routes.js`, where `requireAuth` + `loadWorkspace` set `req.user`, `req.workspace` and `req.membership`, then `requireRole(...)` uses the role groups in `middleware/workspace.js`. Individual workspaces have one `owner` membership, so the same role checks work for them.

Conventions:
- Express 5 forwards async errors: `throw new HttpError(status, message, { code, details })` (`utils/HttpError.js`). `middleware/error.js` returns `{ error, code?, details? }`.
- `validate({ body, query, params })` with Zod 4 schemas in `validators/`. The parsed body replaces `req.body`; the parsed query/params are on `req.valid.query` / `req.valid.params`, because Express 5's `req.query` is read-only.
- Responses wrap the resource (`{ transaction }`, `{ budgets }` …). Schemas' `toJSON` turns `_id` into `id`, and `User` also drops `passwordHash`. Saves of expenses/budgets return `alertsTriggered`.
- Only `status: 'approved', deletedAt: null` transactions count (`countedFilter` in `services/balance.service.js`). Account balances are calculated, never stored. Deletes are soft (`deletedAt`) with a `/restore` route.
- Mongoose 9: use `{ returnDocument: 'after' }`, not `{ new: true }`.
- **Approvals** live in `services/approval.service.js` and work on both `Transaction` and `RecurringRule` (same fields: `status`, `currentApproverId`, `returnedAtStep`, `returnedAmount`, `submittedAt`). Company expenses are created as `draft` and submitted unless `submit: false`. Every action writes an `Approval` document (the timeline). If no other Finance user or Owner exists, the Finance step auto-approves and logs `auto_approve`.
- **Visibility** for transactions is `visibilityConditions(req)` in `transaction.controller.js`, returned as an `$and` array so other `$or` filters can be added. Other people's drafts are never visible; line managers see their direct reports' items. The CSV export and reports reuse `buildListFilter`.
- **Recurring**: `services/recurring.service.js`. Occurrence n = `startDate + n × interval × frequency`, in the workspace timezone. Each occurrence is claimed atomically (`nextIndex`) before it's posted. `postDueRules({ workspaceId })` runs from the daily cron **and** when the dashboard or recurring list loads, so local development doesn't need the cron.
- Public invite routes are `GET /api/invites/:token` and `POST /api/invites/:token/accept`. Accepting requires being signed in with the invited email.
- `/import/*` has its own 2 MB JSON limit (set in `app.js` before the general 100 KB parser).
- **Files** (`services/storage.service.js`, `routes/upload.routes.js`, model `Upload`): kinds receipt | logo | avatar. With Cloudinary keys the browser uploads straight to Cloudinary using `POST /api/uploads/signature`, then `/confirm`; files are "authenticated" and viewed through signed URLs. Without keys, `POST /api/uploads` takes the raw file (4 MB) and stores it in MongoDB. `GET /api/uploads/:id/file` serves it (or redirects to Cloudinary). Who may view: `assertCanView` in `upload.controller.js`. Transactions store `receipt: { uploadId, format, contentType }`.
- **Receipt rule**: `assertReceipt` in `transaction.controller.js` blocks submitting a company expense above `approvalSettings.receiptRequiredAbove` without a receipt (code `RECEIPT_REQUIRED`). Drafts are fine. It's checked before creating, so a refused submit leaves nothing behind.
- **Reversals**: approved company expenses can't be edited or deleted. `POST /transactions/:id/reverse` (Finance/Admin/Owner) creates an approved expense with a **negative** amount and `reversalOf`, so every sum nets out. Amounts are non-zero integers, positive except reversals.
- **Audit log**: call `audit(req, { action, entity, entityId, summary, before, after })` (`services/audit.service.js`) after company changes. It's a no-op for individual workspaces. Read with `GET /w/:id/audit-log` (Owner, Admin, Auditor).
- **Notifications** go through `notify()` (`services/notify.service.js`), which checks each user's preferences (`utils/notificationPrefs.js`: `TYPE_TO_PREF`, defaults) for in-app and email, and never emails demo users. Types not in `TYPE_TO_PREF` (e.g. `ownership_transfer`) are always sent. The daily cron also runs the "bill due in 3 days" alerts and, on Mondays (or `?weekly=1`), the weekly summary (`services/digest.service.js`); both are de-duplicated.
- **Demo** (`services/demo.service.js`, `demoCompany.service.js`): each visitor gets a seeded company ("Northwind Studio Ltd") with Jordan (Finance), Priya (line manager) and Tom (Member), sharing a `demoGroupId`, plus a personal demo workspace. `POST /api/demo/switch-role` swaps the session to another identity.
- **Budgets**: `withProgress` adds `rolledOver` and `available` (amount + carry). Rollover walks back at most 12 periods, and only since `startDate`.
- API test: `scratchpad`-style scripts drive several users with separate cookie jars. Login is rate-limited per IP, so clear `ratelimits` in a throwaway database between big runs.
- **Testing safety:** the user often has their own `npm run dev` (API on :8000 → the **real** database) and client (:5173) running. Run test servers on **other ports** (e.g. `PORT=8100` with a `…_smoketest` `MONGODB_URI`, and the client with `API_PROXY_TARGET=http://localhost:8100 npx vite --port 5174 --bypass-lock`). Before writing anything, check that the test data lands in the throwaway database. A test once wrote to the real database because a "health OK" on :8000 came from the user's server.

## Client (`client/`)

```
npm run dev      # http://localhost:5173 — start the server first; /api is proxied to :8000
npm run build    # production build into dist/
```

React 19 + Vite 8, **JavaScript (.jsx)** as scope §17 now says, Tailwind CSS v4 (`@tailwindcss/vite`, no config file), React Router 7, TanStack Query 5 + Axios, React Hook Form + Zod, Sonner, Recharts, lucide-react. Import alias `@/` = `src/`.

The look follows the design export in `client/Pennywise App.dc.html` (with `support.js`, `_ds/`; reference only, not bundled). Theme colours are CSS variables per `data-theme` (light/dark/ocean) in `src/index.css`, mapped to Tailwind colours (`bg-card`, `text-muted`, `bg-ink`, `bg-lime` …); use those, not raw hex.

- `src/lib/api.js`: the one Axios instance (`withCredentials`, base `/api`). Errors become `ApiError { status, code, details, fieldErrors }`; `applyFieldErrors` copies server validation onto form fields. A 401 marks the user signed out.
- `src/api/`: TanStack Query hooks. Workspace query keys start with `['w', workspaceId]`; mutations invalidate that whole prefix. Mutations without their own `onError` show a toast (default in `lib/queryClient.js`).
- `['me']` holds `{ user, workspaces }` (or null). Never `queryClient.clear()` or remove it: `WorkspaceProvider` stays mounted and would keep stale data. Use `resetSession(qc, me)` from `api/auth.js`.
- `context/WorkspaceContext.jsx`: current workspace = `user.lastWorkspaceId`, plus role flags (`seesMoney`, `managesMoney`, `managesSettings`, `canWrite`) mirroring the server's role groups. UI-only; the server enforces.
- `context/TransactionDrawerContext.jsx`: `openNew(type)` / `openEdit(tx)` for the add/edit drawer from any page.
- Money in forms is typed in pounds and converted with `poundsToPence`; display with `formatGBP` (`lib/format.js`).
- In dev without Resend, auth pages show the emailed link from the API's `dev.token` (`components/DevTokenLink.jsx`). Verification is by link, not the 6-digit code shown in the design mock.
- `pages/` is lazy-loaded except the auth, landing and invite pages. Routes are in `App.jsx`: `/` is the public landing page; `/invite/:token` works signed in or out. Navigation (rail, phone bottom bar and "More" sheet) comes from `useNav()` in `layouts/AppLayout.jsx`. Approvals shows for line managers (`isLineManager` from `GET /w/:id`), Finance and the Owner, with the `pendingApprovals` badge.
- `useWsMutation` (`api/workspace.js`) invalidates in the background instead of awaiting it. If it awaited, an item that leaves a list (e.g. once approved) would unmount and TanStack would skip the caller's `mutate(…, { onSuccess })`.
- After sign-in, `afterSignInPath()` (`routes/guards.jsx`) is used by both Login and `GuestOnly`: it returns the `from` location, a pending invite (sessionStorage `pendingInvite`) or `/dashboard`.
- Company expenses in the transaction drawer: "Save draft" / "Submit for approval", and a read-only details view with the timeline once pending or approved (`components/TransactionDrawer.jsx`, `components/Timeline.jsx`). The details view also shows the receipt and Finance's "Reverse this expense" form.
- Files: `lib/uploads.js` `uploadFile(file, { kind, workspaceId })` handles both providers and shrinks big photos. `components/Receipt.jsx` has "Take photo" (`capture="environment"`) and "Choose file". Images use `fileUrl(uploadId)` (cookie-authenticated, same origin).
- **Theme**: Dark is the default (`index.html` pre-paint script and `ThemeContext`). The accent colour is the CSS variable `--accent` (Tailwind `lime` maps to it), set per workspace by `WorkspaceContext` from `ACCENTS`. Use `bg-lime` / `var(--accent)`, not `#d4f25a`.
- Settings cards are in `pages/settings/SettingsCards.jsx` (photo, notifications, branding, ownership, install app, danger zone). The audit log is a tab of the Team page (`/settings/audit-log`). `/onboarding` shows once for new users with an empty dashboard; `/403` is the no-access page.
- PWA: `public/manifest.webmanifest`, `public/sw.js` (never caches `/api`; registered only in production builds), icons in `public/icons/`.
- `vite.config.js` reads `API_PROXY_TARGET` (default `http://localhost:8000`).
- Buttons have `inline-flex` built in, so hide them on phones with `max-md:hidden` (plain `hidden md:inline-flex` loses).
- Manual browser check: playwright-core scripts driving the installed Edge (`channel: 'msedge'`). One covers the individual flow (register → verify → login → transactions → budgets → demo). Another covers the company flow with four users in separate contexts (submit → line manager → Finance → reimburse, recurring, reports, CSV export/import, team/invites, accepting an invite). Point the API at a throwaway `…_smoketest` database for such runs, never the real one, and run it **without** `--watch`: OneDrive syncing can restart a watched server mid-test.

For reference only: the sibling project `../HR EMPLOYEE MANAGEMENT` uses the same hosting model (one Vercel project: React app at `/`, Express at `/api` through `api/index.js` re-exporting the app, `vercel.json` rewrites + cron). It differs in stack (JavaScript, Postgres/Drizzle, native fetch), so don't copy its code or conventions without checking this scope.

## Testing

```
npm test             # (repo root) server API tests + client unit tests
npm run test:e2e     # Playwright end-to-end (starts its own API :8101 + Vite :5175)
```

- **Server** (`server/test/`, Vitest + Supertest): `globalSetup.js` starts an in-memory MongoDB (`mongodb-memory-server-core`), and `setup.js` sets env vars and refuses any non-local DB. `server/.env` is **never** loaded, so tests can't hit Atlas, Resend or Cloudinary. Helpers are in `test/helpers.js` (`signUp`, `join`, `uploadReceipt`). Files run one at a time, and rate limits are cleared before each test.
- **Client** (`client/src/**/*.test.{js,jsx}`, Vitest + Testing Library + jsdom). `client/vitest.config.js` uses esbuild's automatic JSX, because the Vite React plugin targets Vite 8, not Vitest 3.
- **E2E** (`client/e2e/*.spec.js`, `client/playwright.config.js`): `server/scripts/e2e-server.js` runs the API on an in-memory DB. Locally it uses installed Edge (`PW_CHANNEL` to change); in CI, bundled Chromium. It never reuses existing servers.
- **CI**: `.github/workflows/ci.yml` runs on push to main and on PRs. Jobs: API tests, then client tests + build, then e2e (uploads the Playwright report on failure). No secrets are needed. Vercel installs the server with `--omit=dev`, so test tools never reach production.
- Dates in period tests: London midnight is 23:00 UTC in summer; compare with luxon in `Europe/London`, not `toISOString()`.

## Stack (scope §17)

React 19 + Vite 8 (JavaScript), React Router 7, Tailwind CSS v4, Sonner, Recharts, React Hook Form, lucide-react · Axios + TanStack Query 5 · Node 22 + Express 5 (JavaScript) as Vercel serverless functions · **MongoDB Atlas + Mongoose 9** · bcryptjs · luxon (period maths) · helmet · Zod (schemas shared by client and server) · Cloudinary · Resend + React Email · @react-pdf/renderer · Vercel Cron · Vitest, Supertest, Playwright.

## Architecture constraints

These cut across many files and are easy to get wrong:

- **Workspaces are the tenancy boundary.** Users belong to one or more workspaces (individual or company) through `memberships`. Workspace API routes live under `/api/w/:workspaceId/…`. Every workspace document has `workspaceId`, and every query filters by it after the server has checked membership and role.
- **Role-based visibility is enforced in the database query, not by filtering results or hiding UI** (scope §4). Member: own transactions plus their cost centre's budgets, no balances or income. Line manager: also their direct reports (`memberships.lineManagerId`). Admin, Finance, Auditor, Owner: everything. Dashboard, lists, reports and exports all go through the same rules.
- **Money is integer pence** (`£12.50 = 1250`), never floats. Format with `Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })`. Dates default to `Europe/London` and DD/MM/YYYY. Do period and budget calculations in the workspace timezone (Vercel runs in UTC), respecting `weekStartDay` and `monthStartDay`.
- **Approval state machine (company expenses, §6.8):** `draft → pending_manager → pending_finance → approved`, with `returned` / `rejected` at either step. Each action writes an `approvals` document, which forms the timeline. The server checks that the actor is the current approver and is not the submitter. Resubmission goes back to the line manager if the amount changed, otherwise to the step that returned it. No line manager means it goes straight to Finance. Finance assigns the company account for Company-paid expenses at final approval. Approved expenses are immutable; corrections are reversal transactions (`reversalOf`). Only `approved` expenses count towards budgets and alerts; pending ones show as "committed". Individual workspaces skip all of this (status is always `approved`).
- **Recurring rules** are approved once (company) and then auto-post occurrences as approved. Changing the amount or category of an approved rule sends it back for approval.
- **Alerts** are evaluated when a transaction is saved or approved (budget 80% and 100%, income 90% and 100%), and deduplicated per budget, threshold and period through `alertLog`. The once-daily Vercel Cron job (`POST /api/cron/daily`, secret header) handles recurring posting, approval reminders (3 working days), upcoming bills, the Monday weekly summary and demo clean-up.
- **Serverless: no in-process state between requests.** Sessions, rate limits and tokens live in MongoDB with TTL indexes. Reuse one cached Mongoose connection per function instance (§17: global cache, `maxPoolSize: 5`, `serverSelectionTimeoutMS: 5000`, `autoIndex` off in production; create indexes with a script).
- **Auth:** a DB-backed session ID in an httpOnly, Secure, SameSite=Lax cookie (no JWT in localStorage). Email verification, password reset and invite tokens are stored hashed, expire, and work once. Keep the client and API on the same domain so the cookie works.
- **Files:** the browser uploads directly to Cloudinary with an API-issued signature (the Vercel body limit is about 4.5 MB). Receipts, logos and avatars are private and viewed only through signed, expiring URLs from the API.
- **Demo mode (§12):** "Try the demo" clones seeded demo data per visitor (`isDemo`, `demoExpiresAt`, 24 h; cleaned up by the daily cron) and allows role switching (Member / Line manager / Finance). Demo users can't change email or password, invite people, receive email, transfer ownership or delete the workspace; this is enforced on the server.
- **Accounts:** every workspace starts with a default "Main account". The account field defaults to the last used one (`memberships.lastAccountId`) and is hidden when only one account exists. Company Members never choose an account.
- Company settings (approval limits: receipt required above £25, auto-approve off, reminder days) live in `workspaces.approvalSettings`. Never hard-code them.
