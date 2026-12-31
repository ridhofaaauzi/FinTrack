import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from '@/components/feedback/ErrorBoundary';
import { AppSplashLoader, RouteProgressBar } from '@/components/feedback/PageSkeleton';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/features/auth/AuthContext';
import { AuthPage } from '@/features/auth/AuthPage';

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const TransactionsPage = lazy(() =>
  import('@/features/transactions/TransactionsPage').then((m) => ({ default: m.TransactionsPage })),
);
const BudgetPlanPage = lazy(() =>
  import('@/features/budget/BudgetPlanPage').then((m) => ({ default: m.BudgetPlanPage })),
);
const CategoriesPage = lazy(() =>
  import('@/features/categories/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
);
const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const SavingsPage = lazy(() =>
  import('@/features/savings/SavingsPage').then((m) => ({ default: m.SavingsPage })),
);
const RecurringPage = lazy(() =>
  import('@/features/recurring/RecurringPage').then((m) => ({ default: m.RecurringPage })),
);
const OnboardingPage = lazy(() =>
  import('@/features/financial-profile/OnboardingPage').then((m) => ({ default: m.OnboardingPage })),
);
const WorkLogsPage = lazy(() =>
  import('@/features/worklogs/WorkLogsPage').then((m) => ({ default: m.WorkLogsPage })),
);
const GuidePage = lazy(() =>
  import('@/features/guide/GuidePage').then((m) => ({ default: m.GuidePage })),
);
const WalletsPage = lazy(() =>
  import('@/features/wallets/WalletsPage').then((m) => ({ default: m.WalletsPage })),
);

function RouteFallback() {
  return <RouteProgressBar />;
}

export function AppRouter() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <AppSplashLoader />;
  }

  if (!user) {
    return (
      <ErrorBoundary>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/auth" replace />} />
        </Routes>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/budget" element={<BudgetPlanPage />} />
            <Route path="/savings" element={<SavingsPage />} />
            <Route path="/wallets" element={<WalletsPage />} />
            <Route path="/recurring" element={<RecurringPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/work-logs" element={<WorkLogsPage />} />
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route path="/guide" element={<GuidePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
