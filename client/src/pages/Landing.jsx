import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { BarChart3, Bell, CheckCircle2, FileUp, Repeat, Target, Users, Wallet } from 'lucide-react';
import { useMe, useStartDemo } from '@/api/auth';
import { Logo } from '@/components/Logo';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { Button } from '@/components/ui/Button';

const FEATURES = [
  { icon: Target, title: 'Budgets that warn you', body: 'Overall and per-category budgets, with alerts at 80% and 100% — and when spending gets close to what came in.' },
  { icon: Wallet, title: 'Every account in one place', body: 'Main account, savings, cards and cash, with transfers that don\'t count as spending.' },
  { icon: Repeat, title: 'Recurring bills, posted for you', body: 'Rent, subscriptions and salary post themselves on the day, with a list of what\'s coming up.' },
  { icon: CheckCircle2, title: 'Two-step expense approval', body: 'Line manager first, then Finance. Comments, returns, reminders after 3 working days and a full timeline.' },
  { icon: Users, title: 'Reimbursements tracked', body: 'Out-of-pocket claims stay on Finance\'s list until they\'re marked paid back.' },
  { icon: BarChart3, title: 'Reports you can hand over', body: 'Monthly and yearly summaries, cost centres, approval times — export to CSV or save as PDF.' },
  { icon: FileUp, title: 'Import your bank statement', body: 'Upload a CSV, match the columns, check the preview, and duplicates are skipped.' },
  { icon: Bell, title: 'Built for the UK', body: 'Pounds and pence, DD/MM/YYYY, Europe/London time and financial months that start on payday.' },
];

/** Public landing page (scope §13). Signed-in visitors get a shortcut to their dashboard. */
export default function Landing() {
  const { data: me } = useMe();
  const demo = useStartDemo();
  const navigate = useNavigate();

  const startDemo = () =>
    demo.mutate(undefined, {
      onSuccess: () => {
        toast.success("You're in the demo. Changes are deleted after 24 hours.");
        navigate('/dashboard');
      },
    });

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2" aria-label="Account">
          <div className="hidden sm:block">
            <ThemeSwitcher compact />
          </div>
          {me ? (
            <Button to="/dashboard">Open dashboard</Button>
          ) : (
            <>
              <Button variant="ghost" to="/login">
                Sign in
              </Button>
              <Button to="/register">Get started</Button>
            </>
          )}
        </nav>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-4 px-3 pb-12 sm:px-6">
        <section className="relative overflow-hidden rounded-[28px] bg-panel px-6 py-14 text-white sm:px-12 sm:py-20">
          <div className="absolute -right-32 -bottom-40 size-[480px] rounded-full border-[80px] border-[#1b1d26]" aria-hidden="true" />
          <div className="relative max-w-2xl">
            <span className="inline-flex rounded-full bg-lime px-3 py-1 text-xs font-semibold text-[#0e0f0c]">For you or your whole company</span>
            <h1 className="mt-5 text-[clamp(40px,7vw,76px)] leading-[0.98] tracking-[-0.045em] text-pretty">Know where every pound goes.</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-panel-muted">
              Expense_Tracker tracks your spending against your budget and your income, warns you before you overspend, and runs expense approvals for teams.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <Button variant="lime" size="lg" onClick={startDemo} loading={demo.isPending}>
                Try the demo — no sign-up
              </Button>
              {!me && (
                <Button variant="onPanel" size="lg" to="/register">
                  Create a free account
                </Button>
              )}
            </div>
          </div>
          <div className="relative mt-12 flex flex-wrap gap-2.5" aria-hidden="true">
            <div className="rounded-[18px] bg-[#1b1d26] px-[18px] py-3.5">
              <div className="text-xs text-panel-muted">Eating out</div>
              <div className="mt-1 font-mono text-base">84% of £250</div>
            </div>
            <div className="rounded-[18px] bg-lime px-[18px] py-3.5 text-[#0e0f0c]">
              <div className="text-xs">Claim approved</div>
              <div className="mt-1 font-mono text-base">+£186.40</div>
            </div>
            <div className="rounded-[18px] bg-[#1b1d26] px-[18px] py-3.5">
              <div className="text-xs text-panel-muted">Rent · due 01/12</div>
              <div className="mt-1 font-mono text-base">£995.00</div>
            </div>
          </div>
        </section>

        <section aria-labelledby="features" className="pt-8">
          <h2 id="features" className="px-2 text-[clamp(26px,4vw,36px)]">
            Everything a budget needs, nothing it doesn't.
          </h2>
          <ul className="m-0 mt-6 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4 p-0">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-3xl bg-card p-6">
                <span className="grid size-11 place-items-center rounded-2xl bg-soft">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 text-[17px] tracking-[-0.01em]">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-6 flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-lime p-8 text-[#0e0f0c] sm:p-10">
          <div>
            <h2 className="text-[clamp(24px,3.5vw,34px)]">See it with real-looking numbers.</h2>
            <p className="mt-2 max-w-lg text-[15px]">The demo fills a workspace with three months of transactions, budgets and alerts. It's yours for 24 hours.</p>
          </div>
          <Button size="lg" onClick={startDemo} loading={demo.isPending}>
            Open the demo
          </Button>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 pb-10 text-[13px] text-muted">
        <span>Expense_Tracker · GBP only · Made in the UK</span>
        <span>A portfolio project</span>
      </footer>
    </div>
  );
}
