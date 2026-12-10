# Deploying to Vercel

**Live:** https://ai-expense-tracker-mu-pied.vercel.app (Vercel project `ai-expense-tracker`, deployed 29/11/2026 with `vercel deploy --prod`).

Redeploy from this folder with `vercel deploy --prod`, or connect the GitHub repo in Vercel (Project → Settings → Git) for automatic deploys on push.

One Vercel project serves both halves from this folder:

- `client/` → built with Vite into `client/dist` and served at `/`
- `api/index.js` → a serverless function running the Express app from `server/`, for everything under `/api`
- `vercel.json` → the build, rewrites, cache headers and the **daily cron** (`/api/cron/daily` at 06:00 UTC)

## 1. Push to GitHub, import into Vercel

Create the GitHub repository, push this folder, then in Vercel choose **Add New → Project** and import it. Leave the root directory as this folder; `vercel.json` sets the build.

## 2. Environment variables (Vercel → Project → Settings → Environment Variables)

| Name | Value |
|---|---|
| `MONGODB_URI` | Your Atlas connection string (database `AI_Expense_Tracker`) |
| `APP_URL` | `https://<your-project>.vercel.app` (used in email links) |
| `ALLOWED_ORIGINS` | The same URL (comma-separate any extra domains) |
| `CRON_SECRET` | A long random string. Vercel sends it to the cron as `Authorization: Bearer …` |
| `RESEND_API_KEY` | From resend.com → API Keys (emails are only logged without it) |
| `MAIL_FROM` | e.g. `Expense_Tracker <noreply@yourdomain.com>` once the domain is verified in Resend |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | From cloudinary.com → Settings → API Keys. Without them, receipts are stored in MongoDB (4 MB max each) |

`NODE_ENV=production` is also set as a variable: it turns on secure cookies and turns off the `dev` tokens. Because npm then skips dev dependencies, `vercel.json` installs the client with `--include=dev` (Vite and the other build tools are dev dependencies).

## 3. MongoDB Atlas

- **Network Access:** allow `0.0.0.0/0` (Vercel's IPs change), and keep a strong database password.
- **Indexes:** production doesn't build indexes automatically. Run once from your computer, with `MONGODB_URI` pointing at Atlas:

  ```
  cd server
  npm run db:indexes
  ```

## 4. Cron (daily jobs)

`vercel.json` already declares the cron, so it starts after the first production deploy. Every day it:

- posts due recurring transactions (they are also caught up whenever the dashboard or Recurring page loads)
- sends approval reminders (pending 3+ working days) and "bill due in 3 days" alerts
- sends the weekly summary email on Mondays
- deletes expired demo copies

Check it in Vercel → Project → **Cron Jobs** (you can trigger it by hand there). Hobby plans run crons once a day, which is all this needs.

To run it yourself: `curl -H "Authorization: Bearer $CRON_SECRET" https://<your-project>.vercel.app/api/cron/daily` (add `?weekly=1` to force the weekly summary).
