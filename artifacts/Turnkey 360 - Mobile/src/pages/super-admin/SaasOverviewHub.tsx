import { Link, useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Shield,
  Building2,
  Layers,
  Users,
  Briefcase,
  ExternalLink,
  Plus,
  Database,
  History,
  CheckCircle2,
  PauseCircle,
  Settings2,
} from "lucide-react";

export function SaasOverviewHub() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: overview, isLoading, isError } = useQuery<any>({
    queryKey: ["super_admin_overview"],
    queryFn: async () => {
      const res = await fetch("/api/super-admin/overview", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load SaaS platform overview");
      return parseJsonResponseSafely(res);
    },
  });

  const handlePreviewTenant = async (tenantId: number) => {
    try {
      const res = await fetch("/api/super-admin/switch-tenant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ tenantId }),
      });
      const switched = await parseJsonResponseSafely<any>(res);
      if (switched?.token) {
        try {
          localStorage.setItem("kanak_auth_token", switched.token);
          localStorage.setItem("kanak_current_tenant_id", String(tenantId));
          localStorage.setItem("kanak_pwa_active_role", "super_admin");
          window.dispatchEvent(new Event("kanak_auth_changed"));
        } catch {}
      }
      await queryClient.invalidateQueries();
      toast({
        title: `Previewing ${switched?.tenantName || `Tenant #${tenantId}`}`,
        description: "Navigation, dashboard, currency, and modules updated to this tenant.",
      });
      setLocation("/");
    } catch (err: any) {
      toast({ title: "Switch failed", description: err.message, variant: "destructive" });
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4 py-4">
        <div className="h-28 rounded-2xl bg-muted/60 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-muted/50 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-amber-500/30">
        <CardContent className="p-8 text-center space-y-3">
          <Shield className="w-10 h-10 text-amber-500 mx-auto" />
          <h2 className="text-lg font-bold">Platform Super Admin Sign-In Required</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Your session does not carry an active platform control-plane token. Sign in through the Super Admin Portal to manage tenants and domains.
          </p>
          <Button size="sm" onClick={() => setLocation("/super-admin/login")}>
            Go to Super Admin Login
          </Button>
        </CardContent>
      </Card>
    );
  }

  const stats = overview?.stats || {};
  const tenants: any[] = overview?.tenants || [];
  const domains: any[] = overview?.domains || [];
  const moduleCatalog: any[] = overview?.moduleCatalog || [];
  const auditLogs: any[] = overview?.auditLogs || [];

  const totalSeatsUsed = tenants.reduce((s, t) => s + Number(t.userCount || 0), 0);
  const totalSeatsCap = tenants.reduce((s, t) => s + Number(t.maxUsers || 0), 0);
  const totalProjectsUsed = tenants.reduce((s, t) => s + Number(t.projectCount || 0), 0);
  const totalProjectsCap = tenants.reduce((s, t) => s + Number(t.maxProjects || 0), 0);

  return (
    <div className="space-y-6 pb-10">
      {/* Platform Executive Hero */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950/90 text-white p-6 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-400">
              <Shield className="w-4 h-4" />
              <span>Turnkey 360° Product SaaS Control Plane</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              SaaS Product &amp; Multi-Tenant Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Onboard industry organizations across {domains.length} vertical domains, govern the{" "}
              {moduleCatalog.length} product modules, configure currencies &amp; roles, and audit platform activity.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/super-admin?tab=modules">
              <Button size="sm" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold gap-1.5 text-xs h-9">
                <Plus className="w-4 h-4" /> Onboard Tenant &amp; Modules
              </Button>
            </Link>
            <Link href="/super-admin?tab=erp">
              <Button size="sm" variant="outline" className="bg-slate-900/70 hover:bg-slate-800 text-white border-slate-700 gap-1.5 text-xs h-9">
                <Database className="w-3.5 h-3.5 text-amber-400" /> ERP Connectors
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Platform KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Organizations</span>
              <Building2 className="w-4 h-4 text-primary" />
            </div>
            <p className="text-2xl font-black">{stats.totalTenants ?? tenants.length}</p>
            <p className="text-[11px] text-muted-foreground">
              <span className="text-emerald-600 font-semibold">{stats.activeTenants ?? 0} active</span> ·{" "}
              <span className="text-rose-600 font-semibold">{stats.suspendedTenants ?? 0} suspended</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Industry Domains</span>
              <Layers className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-black">{stats.totalDomains ?? domains.length}</p>
            <p className="text-[11px] text-muted-foreground">
              {moduleCatalog.length} configurable SaaS modules
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Total Workspace Users</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <p className="text-2xl font-black">{stats.totalUsers ?? totalSeatsUsed}</p>
            <p className="text-[11px] text-muted-foreground">
              Across {totalSeatsCap} licensed seats
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Total Active Projects</span>
              <Briefcase className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-black">{stats.totalProjects ?? totalProjectsUsed}</p>
            <p className="text-[11px] text-muted-foreground">
              Quota cap: {totalProjectsCap} projects
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tenant Directory + Domain Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold">Tenant Workspaces &amp; Subscriptions</CardTitle>
              <CardDescription className="text-xs">
                Inspect module access, seats, country currency, or preview any workspace directly.
              </CardDescription>
            </div>
            <Link href="/super-admin?tab=modules">
              <Button size="sm" variant="outline" className="text-xs gap-1.5 h-8">
                <Settings2 className="w-3.5 h-3.5" /> Configure
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {tenants.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-xl border bg-card hover:bg-muted/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">{t.name}</span>
                    <Badge variant="outline" className="text-[10px] capitalize">{t.domainKey}</Badge>
                    <Badge variant="secondary" className="text-[10px] uppercase">{t.planTier || "enterprise"}</Badge>
                    {t.status === "suspended" ? (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <PauseCircle className="w-3 h-3" /> Suspended
                      </Badge>
                    ) : (
                      <Badge className="text-[10px] bg-emerald-600 text-white gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Currency: <strong>{t.currency || "INR"} ({t.currencySymbol || "₹"})</strong> · Modules:{" "}
                    <strong>{(t.enabledModules || []).length}/{moduleCatalog.length}</strong> · Users:{" "}
                    <strong>{t.userCount ?? 0}/{t.maxUsers ?? 25}</strong> · Projects:{" "}
                    <strong>{t.projectCount ?? 0}/{t.maxProjects ?? 20}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link href={`/super-admin?tab=modules&tenantId=${t.id}`}>
                    <Button size="sm" variant="outline" className="h-8 text-xs">
                      Modules &amp; Roles
                    </Button>
                  </Link>
                  <Button
                    size="sm"
                    className="h-8 text-xs gap-1 bg-slate-900 hover:bg-slate-800 text-white"
                    onClick={() => void handlePreviewTenant(t.id)}
                  >
                    <ExternalLink className="w-3 h-3" /> Open Workspace
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Platform Audit Activity */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-bold flex items-center gap-1.5">
                <History className="w-4 h-4 text-primary" /> Platform Audit
              </CardTitle>
              <CardDescription className="text-xs">Recent SaaS governance actions</CardDescription>
            </div>
            <Link href="/super-admin?tab=audit">
              <Button size="sm" variant="ghost" className="text-xs h-7">
                View All
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center">No platform events recorded yet.</p>
            ) : (
              auditLogs.slice(0, 8).map((log: any) => (
                <div key={log.id} className="p-2.5 rounded-lg border bg-muted/20 space-y-0.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-primary truncate">{log.action}</span>
                    {log.targetTenantId && (
                      <Badge variant="outline" className="text-[10px] shrink-0">#{log.targetTenantId}</Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {log.actorEmail} · {log.createdAt ? new Date(log.createdAt).toLocaleString() : ""}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
