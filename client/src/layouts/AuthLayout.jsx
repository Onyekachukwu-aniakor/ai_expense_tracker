import { Outlet } from 'react-router';
import { Logo } from '@/components/Logo';

/** Signed-out pages: dark brand panel on the left, the form on the right (stacks on phones). */
export function AuthLayout() {
  return (
    <div className="flex min-h-dvh flex-wrap gap-3 p-3">
      <aside className="relative flex min-h-[340px] flex-[1_1_420px] flex-col justify-between gap-10 overflow-hidden rounded-[28px] bg-panel p-8 text-white sm:min-h-[520px] sm:p-10">
        <div className="absolute -right-30 -bottom-30 size-[420px] rounded-full border-[70px] border-[#1b1d26]" aria-hidden="true" />
        <Logo className="relative" />
        <div className="relative">
          <h1 className="m-0 max-w-[520px] text-[clamp(36px,5vw,60px)] leading-none tracking-[-0.045em] text-pretty">Know where every pound goes.</h1>
          <p className="mt-4 max-w-[420px] text-base leading-normal text-panel-muted">
            Budgets, alerts and expense approvals — for you or your whole company.
          </p>
        </div>
        <div className="relative flex flex-wrap gap-2.5" aria-hidden="true">
          <div className="rounded-[18px] bg-[#1b1d26] px-[18px] py-3.5">
            <div className="text-xs text-panel-muted">Eating out</div>
            <div className="mt-1 font-mono text-base">84% of £250</div>
          </div>
          <div className="rounded-[18px] bg-lime px-[18px] py-3.5 text-[#0e0f0c]">
            <div className="text-xs">Claim approved</div>
            <div className="mt-1 font-mono text-base">+£186.40</div>
          </div>
        </div>
      </aside>
      <main className="grid flex-[1_1_380px] place-items-center px-4 py-8">
        <div className="flex w-full max-w-[380px] flex-col gap-4">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

/** Heading block used at the top of each auth form. */
export function AuthHeading({ title, children }) {
  return (
    <div>
      <h2 className="m-0 text-[30px]">{title}</h2>
      {children && <div className="mt-1.5 text-sm leading-normal text-pretty text-muted">{children}</div>}
    </div>
  );
}

/** "or" divider between the sign-in and demo buttons. */
export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted2">
      <span className="h-px flex-1 bg-line2/60" />
      or
      <span className="h-px flex-1 bg-line2/60" />
    </div>
  );
}
