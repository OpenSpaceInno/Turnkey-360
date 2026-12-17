import { Component, type ErrorInfo, type ReactNode, useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { getEffectivePermissions, isRouteAllowedForRole } from "@/lib/role-navigation";
import { attachOfflineQueryPersistence } from "@/lib/offlineCache";
import {
  clearUserSessionStorage,
  ensureNativeApiBaseUrl,
  formatFriendlyErrorMessage,
  getConfiguredApiBaseUrl,
} from "@/lib/authFetch";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AdaptiveLayoutController } from "@/components/layout/AdaptiveLayoutController";
import { SplashOverlay } from "@/components/common/SplashOverlay";
import { useMobileMode } from "@/hooks/useMobileMode";
import { useRealtimeEvents } from "@/hooks/useRealtimeEvents";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import NotFound from "@/pages/not-found";

import Dashboard from "@/pages/dashboard";
import MobileHomePage from "@/pages/mobile/MobileHomePage";
import Projects from "@/pages/projects/index";
import MobileProjectsPage from "@/pages/mobile/MobileProjectsPage";
import Tasks from "@/pages/tasks/index";
import ApprovalsPage from "@/pages/approvals/index";
import MobileApprovalsPage from "@/pages/mobile/MobileApprovalsPage";
import MobileNotificationsPage from "@/pages/mobile/MobileNotificationsPage";
import MobileDocumentsPage from "@/pages/mobile/MobileDocumentsPage";
import MobileProcurementPage from "@/pages/mobile/MobileProcurementPage";
import MobileFinancePage from "@/pages/mobile/MobileFinancePage";
import MobileCommunicationsPage from "@/pages/mobile/MobileCommunicationsPage";
import MobileProjectDetailPage from "@/pages/mobile/MobileProjectDetailPage";
import MobileSettingsPage from "@/pages/mobile/MobileSettingsPage";
import {
  MobileLeadsPage,
  MobileMeetingsPage,
  MobileBranchesPage,
  MobileAuditLogsPage,
  MobileTaskTemplatesPage,
} from "@/pages/mobile/MobileExtraPages";

import Leads from "@/pages/leads/index";
import LeadDetail from "@/pages/leads/[id]";
import ProjectDetail from "@/pages/projects/[id]";
import TaskTemplates from "@/pages/task-templates/index";
import Finance from "@/pages/finance/index";
import SiteExpensesPage from "@/pages/site-expenses/index";
import ClientARPage from "@/pages/finance/client-ar";
import VendorAPPage from "@/pages/finance/vendor-ap";
import Procurement from "@/pages/procurement/index";
import ProcurementOrdersPage from "@/pages/procurement/orders";
import ProcurementStockPage from "@/pages/procurement/stock";
import Communications from "@/pages/communications/index";
import Meetings from "@/pages/meetings/index";
import Documents from "@/pages/documents/index";
import Notifications from "@/pages/notifications/index";
import AuditLogs from "@/pages/audit-logs/index";
import Admin from "@/pages/admin/index";
import Settings from "@/pages/settings/index";
import BranchesPage from "@/pages/branches/index";
import LoginPage from "@/pages/login";
import SuperAdminLoginPage from "@/pages/super-admin/login";
import SuperAdminDashboardPage from "@/pages/super-admin/index";
import WorkshopProductionPage from "@/pages/workshop";

const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      // Safety net for any mutation that lacks a local onError handler
      if (!mutation.options.onError) {
        toast({
          title: "Action Could Not Be Completed",
          description: formatFriendlyErrorMessage(error, "Please verify your details and try again."),
          variant: "destructive",
        });
      }
    },
  }),
  defaultOptions: {
    queries: {
      networkMode: "offlineFirst",
      gcTime: 1000 * 60 * 60 * 24,
      staleTime: 1000 * 30,
      retry: (failureCount, error: any) => {
        if (error?.status === 401 || error?.status === 403 || error?.name === "ResponseParseError") {
          return false;
        }
        return failureCount < 1;
      },
    },
  },
});

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; componentStack: string | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null, componentStack: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AppErrorBoundary caught:", error, info);
    this.setState({ componentStack: info?.componentStack || null });
  }
  render() {
    if (this.state.error) {
      const topFrame = (this.state.componentStack || "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(" ");
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-background text-foreground space-y-3">
          <ShieldAlert className="h-8 w-8 text-rose-500" />
          <h2 className="text-base font-bold">Application Error</h2>
          <p className="text-xs text-muted-foreground max-w-sm break-words">
            {formatFriendlyErrorMessage(this.state.error, "An unexpected error occurred while loading the screen.")}
          </p>
          {topFrame && (
            <p className="text-[10px] font-mono text-muted-foreground/70 max-w-sm break-words">
              {topFrame}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null, componentStack: null });
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-primary text-primary-foreground"
            >
              Retry Screen
            </button>
            <button
              type="button"
              onClick={() => {
                clearUserSessionStorage();
                this.setState({ error: null, componentStack: null });
                window.location.href = "/login";
              }}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-border bg-card text-foreground"
            >
              Sign Out
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ProtectedRoute({
  component: Comp,
  componentProps,
}: {
  component: React.ComponentType<any>;
  componentProps?: any;
}) {
  const [location, setLocation] = useLocation();
  const isNative = Capacitor.isNativePlatform();
  let hasStoredSession = true;
  try {
    hasStoredSession = Boolean(
      localStorage.getItem("kanak_auth_token") || localStorage.getItem("kanak_current_user_id"),
    );
  } catch {
    hasStoredSession = false;
  }
  const missingNativeBackend = isNative && !getConfiguredApiBaseUrl();
  const shouldRedirectToLogin = missingNativeBackend || (isNative && !hasStoredSession);
  const { data: user, isLoading } = useGetCurrentUser({
    query: {
      enabled: !shouldRedirectToLogin,
      retry: 1,
      staleTime: 30_000,
    },
  } as any);
  // Ensure runtime currency/tax/locale configuration is synced synchronously before any protected route paints
  useTenantConfig();

  useEffect(() => {
    if (shouldRedirectToLogin || (!isLoading && !user)) {
      if (location !== "/login") {
        setLocation("/login");
      }
    }
  }, [shouldRedirectToLogin, isLoading, user, location, setLocation]);

  if (shouldRedirectToLogin || (!isLoading && !user)) {
    return <LoginPage />;
  }

  if (isLoading || !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6 text-center">
        <div className="w-full max-w-xs rounded-2xl border border-border bg-card p-6 shadow-sm space-y-3">
          <div className="w-9 h-9 mx-auto rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-foreground">Opening Turnkey 360°</p>
            <p className="text-xs text-muted-foreground">Loading your workspace...</p>
          </div>
          <button
            type="button"
            onClick={() => {
              clearUserSessionStorage();
              setLocation("/login");
            }}
            className="text-xs font-semibold text-primary underline"
          >
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  const role = user.activeRole as string;
  const permissions = getEffectivePermissions(user);
  const enabledModules = (user as any).enabledModules as string[] | undefined;
  const tenantStatus = (user as any).tenantStatus as string | undefined;
  const isPlatformActor = Boolean((user as any).isSuperAdmin || (user as any).scope === "platform");
  const normalizedPath = location === "/dashboard" ? "/" : location;

  if (tenantStatus === "suspended" && !isPlatformActor) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[420px] text-center space-y-3 p-6">
        <ShieldAlert className="h-10 w-10 text-destructive" />
        <h2 className="text-xl font-bold">Workspace Suspended</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          Access to this organization&apos;s SaaS workspace ({(user as any).tenantName || "Tenant"}) has been temporarily suspended by the Product Administrator.
        </p>
        <button
          type="button"
          onClick={() => {
            clearUserSessionStorage();
            void fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            setLocation("/login");
          }}
          className="px-4 py-2 text-xs font-semibold rounded-md bg-destructive text-destructive-foreground hover:bg-destructive/90"
        >
          Sign Out
        </button>
      </div>
    );
  }

  if (!isRouteAllowedForRole(role, normalizedPath, permissions, enabledModules) && !isPlatformActor) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[360px] text-center space-y-3 p-6">
        <ShieldAlert className="h-8 w-8 text-amber-500" />
        <h2 className="text-lg font-semibold">Access Restricted</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          Your active role ({role.replace(/_/g, " ")}) does not have permission to view this page.
        </p>
        <button
          type="button"
          onClick={() => setLocation("/")}
          className="px-4 py-2 text-xs font-medium rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  return <Comp {...componentProps} />;
}

function withRoleGuard<P extends object>(Component: React.ComponentType<P>) {
  return function GuardedComponent(props: P) {
    return <ProtectedRoute component={Component} componentProps={props} />;
  };
}

const GuardedLeadDetail = withRoleGuard(LeadDetail);

function AdaptiveRoute({
  desktopComponent: DesktopComp,
  mobileComponent: MobileComp,
  mobileProps,
}: {
  desktopComponent: React.ComponentType<any>;
  mobileComponent?: React.ComponentType<any>;
  mobileProps?: Record<string, any>;
}) {
  const { isMobileMode } = useMobileMode();
  const ActiveComp = isMobileMode && MobileComp ? MobileComp : DesktopComp;
  const propsToPass = isMobileMode && MobileComp ? mobileProps : undefined;
  return <ProtectedRoute component={ActiveComp} componentProps={propsToPass} />;
}

function Router() {
  return (
    <Switch>
      <Route path="/login" component={LoginPage} />
      <Route path="/super-admin/login" component={SuperAdminLoginPage} />
      <Route>
        <AdaptiveLayoutController>
          <Switch>
            <Route path="/">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Dashboard}
                  mobileComponent={MobileHomePage}
                />
              )}
            </Route>
            <Route path="/dashboard">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Dashboard}
                  mobileComponent={MobileHomePage}
                />
              )}
            </Route>
            <Route path="/index.html">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Dashboard}
                  mobileComponent={MobileHomePage}
                />
              )}
            </Route>
            
            <Route path="/leads">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Leads}
                  mobileComponent={MobileLeadsPage}
                />
              )}
            </Route>
            <Route path="/leads/:id" component={GuardedLeadDetail} />
            
            <Route path="/projects">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Projects}
                  mobileComponent={MobileProjectsPage}
                />
              )}
            </Route>
            <Route path="/projects/:id">
              {() => (
                <AdaptiveRoute
                  desktopComponent={ProjectDetail}
                  mobileComponent={MobileProjectDetailPage}
                />
              )}
            </Route>
            
            <Route path="/tasks">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Tasks}
                  mobileComponent={MobileApprovalsPage}
                  mobileProps={{ defaultTab: "tasks" }}
                />
              )}
            </Route>
            <Route path="/approvals">
              {() => (
                <AdaptiveRoute
                  desktopComponent={ApprovalsPage}
                  mobileComponent={MobileApprovalsPage}
                  mobileProps={{ defaultTab: "approvals" }}
                />
              )}
            </Route>
            <Route path="/task-templates">
              {() => (
                <AdaptiveRoute
                  desktopComponent={TaskTemplates}
                  mobileComponent={MobileTaskTemplatesPage}
                />
              )}
            </Route>
            <Route path="/workshop">
              {() => <ProtectedRoute component={WorkshopProductionPage} />}
            </Route>
            <Route path="/finance/ar">
              {() => (
                <AdaptiveRoute
                  desktopComponent={ClientARPage}
                  mobileComponent={MobileFinancePage}
                  mobileProps={{ defaultTab: "ar" }}
                />
              )}
            </Route>
            <Route path="/finance/ap">
              {() => (
                <AdaptiveRoute
                  desktopComponent={VendorAPPage}
                  mobileComponent={MobileFinancePage}
                  mobileProps={{ defaultTab: "ap" }}
                />
              )}
            </Route>
            <Route path="/finance">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Finance}
                  mobileComponent={MobileFinancePage}
                  mobileProps={{ defaultTab: "overview" }}
                />
              )}
            </Route>
            <Route path="/site-expenses">
              {() => <ProtectedRoute component={SiteExpensesPage} />}
            </Route>
            <Route path="/procurement/orders">
              {() => (
                <AdaptiveRoute
                  desktopComponent={ProcurementOrdersPage}
                  mobileComponent={MobileProcurementPage}
                  mobileProps={{ defaultTab: "orders" }}
                />
              )}
            </Route>
            <Route path="/procurement/stock">
              {() => (
                <AdaptiveRoute
                  desktopComponent={ProcurementStockPage}
                  mobileComponent={MobileProcurementPage}
                  mobileProps={{ defaultTab: "stock" }}
                />
              )}
            </Route>
            <Route path="/procurement">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Procurement}
                  mobileComponent={MobileProcurementPage}
                  mobileProps={{ defaultTab: "requests" }}
                />
              )}
            </Route>
            <Route path="/communications">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Communications}
                  mobileComponent={MobileCommunicationsPage}
                />
              )}
            </Route>
            <Route path="/meetings">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Meetings}
                  mobileComponent={MobileMeetingsPage}
                />
              )}
            </Route>
            <Route path="/documents">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Documents}
                  mobileComponent={MobileDocumentsPage}
                />
              )}
            </Route>
            <Route path="/notifications">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Notifications}
                  mobileComponent={MobileNotificationsPage}
                />
              )}
            </Route>
            <Route path="/audit-logs">
              {() => (
                <AdaptiveRoute
                  desktopComponent={AuditLogs}
                  mobileComponent={MobileAuditLogsPage}
                />
              )}
            </Route>
            <Route path="/admin">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Admin}
                  mobileComponent={MobileSettingsPage}
                />
              )}
            </Route>
            <Route path="/settings">
              {() => (
                <AdaptiveRoute
                  desktopComponent={Settings}
                  mobileComponent={MobileSettingsPage}
                />
              )}
            </Route>
            <Route path="/branches">
              {() => (
                <AdaptiveRoute
                  desktopComponent={BranchesPage}
                  mobileComponent={MobileBranchesPage}
                />
              )}
            </Route>
            <Route path="/super-admin">
              {() => <ProtectedRoute component={SuperAdminDashboardPage} />}
            </Route>
            
            <Route component={NotFound} />
          </Switch>
        </AdaptiveLayoutController>
      </Route>
    </Switch>
  );
}

function RealtimeSubscriber() {
  useRealtimeEvents();
  return null;
}

function App() {
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      ensureNativeApiBaseUrl().catch(() => {});
    }
    return attachOfflineQueryPersistence(queryClient);
  }, []);

  return (
    <AppErrorBoundary>
      <div className="min-h-screen bg-background text-foreground">
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <SplashOverlay />
            <RealtimeSubscriber />
            <WouterRouter base={import.meta.env.BASE_URL === "./" ? "" : import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <Router />
            </WouterRouter>
            <Toaster />
          </TooltipProvider>
        </QueryClientProvider>
      </div>
    </AppErrorBoundary>
  );
}

export default App;
