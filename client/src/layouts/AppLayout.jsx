import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ArrowLeftRight, BarChart3, Bell, CircleCheck, LayoutDashboard, LogOut, MoreHorizontal, Plus, ReceiptPoundSterling, Repeat, Search, Settings, Tags, Target, Upload, Users, Wallet } from 'lucide-react';
import { useLogout } from '@/api/auth';
import { useNotifications, useWorkspaceDetails } from '@/api/workspace';
import { LogoMark } from '@/components/Logo';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { WorkspaceSwitcher } from '@/components/WorkspaceSwitcher';
import { TransactionDrawerProvider, useTransactionDrawer } from '@/context/TransactionDrawerContext';
import { useWorkspace } from '@/context/WorkspaceContext';
import { cn } from '@/lib/cn';
import { UserAvatar } from '@/components/Avatar';
import { RailSignOut } from '@/components/SignOutButton';
import { useSwitchDemoRole } from '@/api/auth';
import { toast } from 'sonner';

/**
 * Pages each role can open (scope §13). The first three are the phone's bottom bar;
 * the rest go in its "More" sheet. Approvals shows for line managers, Finance and the Owner.
 */
function useNav() {
  const { seesMoney, isCompany, role, managesMoney } = useWorkspace();
  const { data: details } = useWorkspaceDetails();
  const approver = isCompany && (details?.isLineManager || ['finance', 'owner'].includes(role));
  return [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/transactions', label: 'Transactions', short: 'Activity', icon: ArrowLeftRight },
    { to: '/budgets', label: 'Budgets', icon: Target },
    approver && { to: '/approvals', label: 'Approvals', icon: CircleCheck, badge: details?.pendingApprovals ?? 0 },
    { to: '/recurring', label: 'Recurring', icon: Repeat },
    isCompany && { to: '/reimbursements', label: 'Reimburse', icon: ReceiptPoundSterling },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    seesMoney && { to: '/accounts', label: 'Accounts', icon: Wallet },
    { to: '/categories', label: 'Categories', icon: Tags },
    { to: '/notifications', label: 'Alerts', icon: Bell, mobileOnly: true },
    managesMoney && { to: '/import', label: 'Import', icon: Upload, mobileOnly: true },
    isCompany && seesMoney && { to: '/settings/members', label: 'Team', icon: Users },
  ].filter(Boolean);
}

/** Signed-in shell from the design: icon rail (desktop), top bar, bottom pill nav (phones). */
export function AppLayout() {
  return (
    <TransactionDrawerProvider>
      <div className="flex min-h-dvh">
        <Rail />
        <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 pt-5 pb-4 md:pt-6 md:pr-8 md:pb-10 md:pl-2">
          <DemoBanner />
          <TopBar />
          <Outlet />
          <MobileNav />
        </main>
      </div>
    </TransactionDrawerProvider>
  );
}

function RailLink({ to, label, icon: Icon, badge, end }) {
  return (
    <NavLink
      end={end}
      to={to}
      title={label}
      className={({ isActive }) =>
        cn(
          'relative flex w-16 flex-col items-center gap-[5px] rounded-[14px] pt-2 pb-[7px] transition',
          isActive ? 'bg-ink text-inkfg' : 'text-muted hover:bg-card hover:text-text',
        )
      }
    >
      <Icon className="size-5" strokeWidth={2} />
      <span className="text-[10px] leading-none font-medium tracking-[.01em]">{label}</span>
      {badge > 0 && (
        <span className="absolute top-1 right-[3px] grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-bg bg-lime px-1 text-[10px] font-bold text-[#0e0f0c]">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </NavLink>
  );
}

function Rail() {
  const nav = useNav();
  return (
    <aside className="sticky top-0 hidden h-dvh w-[84px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto py-6 md:flex print:hidden" aria-label="Main navigation">
      <Link to="/dashboard" aria-label="Expense_Tracker home" className="mb-5">
        <LogoMark variant="panel" className="size-10 rounded-xl" />
      </Link>
      {nav
        .filter((item) => !item.mobileOnly)
        .map((item) => (
          <RailLink key={item.to} {...item} />
        ))}
      <div className="mt-auto" />
      <RailLink to="/settings" label="Settings" icon={Settings} end />
      <RailSignOut />
      <UserMenu />
    </aside>
  );
}

function UserMenu() {
  const { user } = useWorkspace();
  const logout = useLogout();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={root} className="relative mt-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="rounded-full hover:brightness-95"
      >
        <UserAvatar user={user} />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-0 left-[calc(100%+10px)] z-30 w-60 rounded-[20px] border border-line bg-card p-2 shadow-[0_20px_50px_rgba(10,11,20,.22)]">
          <div className="px-2.5 py-2">
            <div className="truncate text-sm font-semibold">
              {user?.firstName} {user?.lastName}
            </div>
            <div className="truncate text-xs text-muted2">{user?.email}</div>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })}
            className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-soft"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function SearchBox() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        navigate(`/transactions${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ''}`);
        setQ('');
      }}
      className="hidden h-10 min-w-[240px] items-center gap-2 rounded-full border border-line bg-card px-3.5 text-sm text-muted2 focus-within:border-ink lg:flex"
    >
      <Search className="size-4 shrink-0" />
      <label htmlFor="global-search" className="sr-only">
        Search transactions
      </label>
      <input
        id="global-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search transactions"
        className="min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-muted2"
      />
    </form>
  );
}

function Bell_() {
  const { data } = useNotifications({ unread: true, limit: 1 });
  const count = data?.unreadCount ?? 0;
  const { pathname } = useLocation();
  const active = pathname.startsWith('/notifications');
  return (
    <Link
      to="/notifications"
      aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
      className={cn('relative grid size-11 shrink-0 place-items-center rounded-full border border-line', active ? 'bg-ink text-inkfg' : 'bg-card hover:bg-soft')}
    >
      <Bell className="size-[17px]" />
      {count > 0 && (
        <span className="absolute -top-[3px] -right-[3px] grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-bg bg-alarm px-[5px] text-[10px] font-bold text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}

function TopBar() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 print:hidden">
      <WorkspaceSwitcher />
      <div className="flex items-center gap-2">
        <SearchBox />
        <Link to="/transactions" aria-label="Search transactions" className="grid size-11 place-items-center rounded-full border border-line bg-card lg:hidden">
          <Search className="size-[17px]" />
        </Link>
        <div className="hidden sm:block">
          <ThemeSwitcher compact />
        </div>
        <Bell_ />
      </div>
    </header>
  );
}

function useCountdown(until) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [until]);
  if (!until) return null;
  const mins = Math.max(0, Math.round((new Date(until) - now) / 60_000));
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

const DEMO_ROLES = [
  { value: 'member', label: 'Member' },
  { value: 'line_manager', label: 'Line manager' },
  { value: 'finance', label: 'Finance' },
];

function DemoBanner() {
  const { isDemo, user } = useWorkspace();
  const left = useCountdown(isDemo ? user?.demoExpiresAt : null);
  const switchRole = useSwitchDemoRole();
  const navigate = useNavigate();
  if (!isDemo) return null;
  const change = (role) =>
    role !== user?.demoRole &&
    switchRole.mutate(role, {
      onSuccess: ({ user: u }) => {
        toast.success(`Now viewing as ${u.firstName} (${DEMO_ROLES.find((r) => r.value === role).label})`);
        navigate(role === 'finance' ? '/dashboard' : role === 'line_manager' ? '/approvals' : '/transactions');
      },
    });
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-panel py-2 pr-2 pl-4 text-[13px] text-white print:hidden" role="status">
      <span className="flex items-center gap-2 font-semibold">
        <span className="size-2 rounded-full bg-lime" />
        Demo workspace
      </span>
      <span className="min-w-[180px] flex-1 py-1.5 text-panel-muted">
        {left && `Resets in ${left} · `}Email, password changes and deletion are switched off
      </span>
      {user?.demoRole && (
        <div className="flex items-center gap-2">
          <span className="text-panel-muted">View as</span>
          <div role="radiogroup" aria-label="Demo role" className="flex rounded-full bg-[#24261f] p-[3px]">
            {DEMO_ROLES.map((r) => (
              <button
                key={r.value}
                type="button"
                role="radio"
                aria-checked={user.demoRole === r.value}
                disabled={switchRole.isPending}
                onClick={() => change(r.value)}
                className={`rounded-full px-3 py-1.5 font-medium whitespace-nowrap ${user.demoRole === r.value ? 'bg-lime text-[#0e0f0c]' : 'text-panel-muted hover:text-white'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <Link to="/register" className="rounded-full border border-[#3a3c35] px-3.5 py-1.5 font-semibold">
        Create a real account
      </Link>
    </div>
  );
}

function MobileNav() {
  const nav = useNav();
  const { openNew } = useTransactionDrawer();
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  const logout = useLogout();
  const navigate = useNavigate();
  const main = nav.slice(0, 3); // Dashboard, Activity, Budgets
  const rest = [...nav.slice(3), { to: '/settings', label: 'Settings', icon: Settings }];
  const inMore = rest.some((r) => pathname.startsWith(r.to));

  const item = (on) =>
    cn('flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-full text-[10px] leading-none font-medium', on ? 'bg-[#2c2f38] text-lime' : 'text-panel-muted');

  return (
    <>
      <nav className="sticky bottom-3 z-20 mt-2 flex items-center gap-1 rounded-full bg-panel p-1.5 shadow-[0_12px_32px_rgba(14,15,12,.25)] md:hidden print:hidden" aria-label="Main navigation">
        {main.slice(0, 2).map(({ to, label, short, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => item(isActive)}>
            <Icon className="size-5" />
            {short ?? label}
          </NavLink>
        ))}
        <button type="button" onClick={() => openNew()} aria-label="Add transaction" className="grid size-[52px] shrink-0 place-items-center rounded-full bg-lime text-[#0e0f0c]">
          <Plus className="size-[22px]" strokeWidth={2.5} />
        </button>
        {main.slice(2).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => item(isActive)}>
            <Icon className="size-5" />
            {label}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMore(true)} className={item(inMore || more)} aria-haspopup="dialog">
          <MoreHorizontal className="size-5" />
          More
        </button>
      </nav>

      {more && (
        <>
          <div className="fixed inset-0 z-30 bg-[rgba(10,11,20,.45)] md:hidden" onClick={() => setMore(false)} aria-hidden="true" />
          <div role="dialog" aria-label="All pages" className="fixed right-3 bottom-3 left-3 z-40 flex flex-col gap-1 rounded-[28px] bg-card p-4 shadow-[0_30px_80px_rgba(10,11,20,.35)] md:hidden">
            <div className="flex items-center justify-between px-2 pt-1 pb-2.5">
              <span className="text-[15px] font-semibold">All pages</span>
              <button type="button" onClick={() => setMore(false)} className="text-[13px] text-muted">
                Close
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {rest.map(({ to, label, icon: Icon, badge }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMore(false)}
                  className={({ isActive }) =>
                    cn('flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-[18px] text-xs font-medium', isActive ? 'bg-ink text-inkfg' : 'bg-soft')
                  }
                >
                  <Icon className="size-5" />
                  {label}
                  {badge > 0 && <span className="text-[11px] font-normal text-muted2">{badge} waiting</span>}
                </NavLink>
              ))}
            </div>
            <div className="mt-2 flex justify-center sm:hidden">
              <ThemeSwitcher compact />
            </div>
            <button
              type="button"
              onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login', { replace: true }) })}
              className="mt-2 grid h-12 place-items-center rounded-full border border-line text-sm font-medium"
            >
              Sign out
            </button>
          </div>
        </>
      )}
    </>
  );
}
