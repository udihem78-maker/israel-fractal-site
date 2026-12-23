import { type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/lib/query-client';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import {
  AuthProvider, AuthCacheInvalidator, Home, SignInPage, SignUpPage, AccountPage,
} from '@/components/auth-gate';
import DirectoryPage from '@/pages/directory';
import Analysis from '@/pages/analysis';
import Sources from '@/pages/sources';
import BodiesPage from '@/pages/bodies';
import DomainsPage from '@/pages/domains';
import GovernmentsPage from '@/pages/governments';
import { Shell } from '@/components/shell';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const queryClient = createQueryClient();

function Router() {
  return (
    <Shell>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          <Route path="/account" component={AccountPage} />
          <Route path="/directory" component={DirectoryPage} />
          <Route path="/analysis" component={Analysis} />
          <Route path="/sources" component={Sources} />
          <Route path="/bodies" component={BodiesPage} />
          <Route path="/domains" component={DomainsPage} />
          <Route path="/governments" component={GovernmentsPage} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </Shell>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <WouterRouter base={basePath}>
    <AuthProvider>
    <QueryClientProvider client={queryClient}>
      <AuthCacheInvalidator />
      <TooltipProvider>
          <Router />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
    </AuthProvider>
    </WouterRouter>
  );
}

export default App;
