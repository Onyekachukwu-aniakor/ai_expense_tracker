import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { PageLoader } from '@/components/ui/Spinner';
import { AppLayout } from '@/layouts/AppLayout';
import { AuthLayout } from '@/layouts/AuthLayout';
import { GuestOnly, RequireAuth } from '@/routes/guards';

// Auth pages are small and load with the app; signed-in pages load on demand
// (the dashboard pulls in Recharts).
import Login from '@/pages/auth/Login';
import Register from '@/pages/auth/Register';
import CheckEmail from '@/pages/auth/CheckEmail';
import VerifyEmail from '@/pages/auth/VerifyEmail';
import ForgotPassword from '@/pages/auth/ForgotPassword';
import ResetPassword from '@/pages/auth/ResetPassword';
import AcceptInvite from '@/pages/auth/AcceptInvite';
import NotFound from '@/pages/NotFound';
import Landing from '@/pages/Landing';

const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Transactions = lazy(() => import('@/pages/Transactions'));
const Budgets = lazy(() => import('@/pages/Budgets'));
const Accounts = lazy(() => import('@/pages/Accounts'));
const Categories = lazy(() => import('@/pages/Categories'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const Settings = lazy(() => import('@/pages/Settings'));
const Recurring = lazy(() => import('@/pages/Recurring'));
const Approvals = lazy(() => import('@/pages/Approvals'));
const Reimbursements = lazy(() => import('@/pages/Reimbursements'));
const Reports = lazy(() => import('@/pages/Reports'));
const Import = lazy(() => import('@/pages/Import'));
const Members = lazy(() => import('@/pages/Members'));
const Onboarding = lazy(() => import('@/pages/Onboarding'));
const NoAccess = lazy(() => import('@/pages/NoAccess'));

const page = (Component) => (
  <Suspense fallback={<PageLoader />}>
    <Component />
  </Suspense>
);

// Routes follow project-scope.md §13.
export default function App() {
  return (
    <Routes>
      <Route index element={<Landing />} />

      <Route element={<AuthLayout />}>
        <Route element={<GuestOnly />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="check-email" element={<CheckEmail />} />
          <Route path="forgot-password" element={<ForgotPassword />} />
        </Route>
        {/* Opened from email links, so they work signed in or out */}
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route path="invite/:token" element={<AcceptInvite />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="dashboard" element={page(Dashboard)} />
          <Route path="transactions" element={page(Transactions)} />
          <Route path="budgets" element={page(Budgets)} />
          <Route path="accounts" element={page(Accounts)} />
          <Route path="categories" element={page(Categories)} />
          <Route path="notifications" element={page(Notifications)} />
          <Route path="settings" element={page(Settings)} />
          <Route path="settings/profile" element={page(Settings)} />
          <Route path="settings/members" element={page(Members)} />
          <Route path="settings/cost-centres" element={page(Members)} />
          <Route path="recurring" element={page(Recurring)} />
          <Route path="approvals" element={page(Approvals)} />
          <Route path="reimbursements" element={page(Reimbursements)} />
          <Route path="reports" element={page(Reports)} />
          <Route path="import" element={page(Import)} />
          <Route path="settings/audit-log" element={page(Members)} />
          <Route path="onboarding" element={page(Onboarding)} />
          <Route path="403" element={page(NoAccess)} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
