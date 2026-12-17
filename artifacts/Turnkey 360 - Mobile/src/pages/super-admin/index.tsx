import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser, getGetCurrentUserQueryKey } from "@workspace/api-client-react";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { COUNTRY_CURRENCY_PRESETS, resolveCurrencySymbolForCode } from "@/lib/currency";
import {
  Shield,
  Building2,
  Layers,
  Database,
  Plus,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  PauseCircle,
  PlayCircle,
  Trash2,
  History,
  KeyRound,
  Copy,
  Users,
} from "lucide-react";

export default function SuperAdminDashboardPage() {
  const [, setLocation] = useLocation();
  const searchStr = useSearch();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: user } = useGetCurrentUser();
  const isSuperAdmin = Boolean(
    (user as any)?.scope === "platform" &&
      ((user as any)?.isSuperAdmin || (user as any)?.activeRole === "super_admin"),
  );

  const searchParams = new URLSearchParams(searchStr);
  const urlTab = searchParams.get("tab") || "modules";
  const urlTenantId = Number(searchParams.get("tenantId") || 0);
  const [activeTab, setActiveTab] = useState<string>(urlTab);

  useEffect(() => {
    if (["modules", "domains", "erp", "audit"].includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const { data: overview, isLoading, isError: isOverviewError, refetch } = useQuery<any>({
    queryKey: ["super_admin_overview"],
    queryFn: async () => {
      const res = await fetch("/api/super-admin/overview", { credentials: "include" });
      if (!res.ok) throw new Error("Super Admin access required");
      return parseJsonResponseSafely(res);
    },
    enabled: isSuperAdmin,
  });

  const { data: erpProfilesData, refetch: refetchErp } = useQuery<any[]>({
    queryKey: ["erp_profiles"],
    queryFn: async () => {
      const res = await fetch("/api/erp/profiles", { credentials: "include" });
      if (!res.ok) return [];
      return parseJsonResponseSafely(res);
    },
    enabled: isSuperAdmin,
  });

  const { data: availablePerms = [] } = useQuery<any[]>({
    queryKey: ["/api/permissions"],
    queryFn: async () => {
      const res = await fetch("/api/permissions", { credentials: "include" });
      if (!res.ok) return [];
      return parseJsonResponseSafely(res);
    },
    enabled: isSuperAdmin,
  });

  const [selectedTenantId, setSelectedTenantId] = useState<number>(urlTenantId || 1);
  useEffect(() => {
    if (urlTenantId > 0) setSelectedTenantId(urlTenantId);
  }, [urlTenantId]);

  const [newTenantName, setNewTenantName] = useState("");
  const [newTenantDomain, setNewTenantDomain] = useState("interiors");
  const [newTenantPlanTier, setNewTenantPlanTier] = useState("enterprise");
  const [newTenantProductTitle, setNewTenantProductTitle] = useState("Turnkey 360°");
  const [newTenantModules, setNewTenantModules] = useState<string[] | null>(null);
  const [newTenantCountryCode, setNewTenantCountryCode] = useState("IN");
  const [newTenantCurrency, setNewTenantCurrency] = useState("INR");
  const [newTenantSymbol, setNewTenantSymbol] = useState("₹");
  const [newTenantLocale, setNewTenantLocale] = useState("en-IN");
  const [newTenantTimezone, setNewTenantTimezone] = useState("Asia/Kolkata");
  const [newTenantTaxLabel, setNewTenantTaxLabel] = useState("GST");
  const [newTenantTaxIdLabel, setNewTenantTaxIdLabel] = useState("GSTIN");
  const [newTenantTaxRate, setNewTenantTaxRate] = useState("18");
  const [newTenantMaxUsers, setNewTenantMaxUsers] = useState("25");
  const [newTenantMaxProjects, setNewTenantMaxProjects] = useState("20");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [creatingTenant, setCreatingTenant] = useState(false);
  const [provisionedCreds, setProvisionedCreds] = useState<{ tenantName: string; email: string; temporaryPassword: string } | null>(null);

  const [editingRole, setEditingRole] = useState<any | null>(null);
  const [editingRolePerms, setEditingRolePerms] = useState<string[]>([]);
  const [savingRolePerms, setSavingRolePerms] = useState(false);

  const [newErpName, setNewErpName] = useState("");
  const [newErpFormat, setNewErpFormat] = useState("json");
  const [newErpWebhook, setNewErpWebhook] = useState("");
  const [savingErp, setSavingErp] = useState(false);
  const [pendingDeleteTenant, setPendingDeleteTenant] = useState<any | null>(null);

  const tenants: any[] = overview?.tenants || [];
  const domains: any[] = overview?.domains || [];
  const masterSummaries: any[] = overview?.masterSummaries || [];
  const moduleCatalog: any[] = overview?.moduleCatalog || [];
  const auditLogs: any[] = overview?.auditLogs || [];
  const erpProfiles: any[] = erpProfilesData || overview?.erpProfiles || [];
  const activeTenant = tenants.find((t) => t.id === selectedTenantId) || tenants[0];

  const { data: tenantRoles = [], refetch: refetchTenantRoles } = useQuery<any[]>({
    queryKey: ["super_admin_tenant_roles", activeTenant?.id],
    queryFn: async () => {
      if (!activeTenant?.id) return [];
      const res = await fetch(`/api/super-admin/tenants/${activeTenant.id}/roles`, { credentials: "include" });
      if (!res.ok) return [];
      return parseJsonResponseSafely(res);
    },
    enabled: Boolean(isSuperAdmin && activeTenant?.id),
  });

  useEffect(() => {
    const dom = domains.find((d) => d.domainKey === newTenantDomain);
    if (dom && newTenantModules === null) {
      setNewTenantModules(Array.isArray(dom.defaultModules) ? [...dom.defaultModules] : []);
    }
  }, [domains, newTenantDomain, newTenantModules]);

  if (!isSuperAdmin || isOverviewError) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center space-y-3">
        <Shield className="w-10 h-10 text-amber-500" />
        <h2 className="text-lg font-bold">Product Admin Access Required</h2>
        <p className="text-xs text-muted-foreground max-w-sm">
          Sign in with your Super Admin credentials to manage SaaS tenants, domain modules, and ERP connectors.
        </p>
        <Button size="sm" onClick={() => setLocation("/super-admin/login")}>
          Go to Super Admin Login
        </Button>
      </div>
    );
  }

  const handleSaveTenantRolePerms = async () => {
    if (!activeTenant || !editingRole) return;
    setSavingRolePerms(true);
    try {
      const res = await fetch(`/api/super-admin/tenants/${activeTenant.id}/roles/${editingRole.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ permissions: editingRolePerms }),
      });
      await parseJsonResponseSafely(res);
      await refetchTenantRoles();
      setEditingRole(null);
      toast({
        title: "Tenant Role Permissions Updated",
        description: `Updated ${editingRole.name} permissions for ${activeTenant.name}.`,
      });
    } catch (err: any) {
      toast({ title: "Save failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingRolePerms(false);
    }
  };

  const patchTenant = async (tenantId: number, payload: Record<string, any>, successTitle: string, successDesc?: string) => {
    try {
      const res = await fetch(`/api/super-admin/tenants/${tenantId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      await parseJsonResponseSafely(res);
      await refetch();
      queryClient.invalidateQueries({ queryKey: getGetCurrentUserQueryKey() });
      queryClient.invalidateQueries({ queryKey: ["workspace_config"] });
      toast({ title: successTitle, description: successDesc });
    } catch (err: any) {
      toast({ title: "Update failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    }
  };

  const handleToggleModule = (tenant: any, moduleKey: string, enabled: boolean) => {
    const current = Array.isArray(tenant.enabledModules) ? tenant.enabledModules : [];
    const nextModules = enabled
      ? Array.from(new Set([...current, moduleKey]))
      : current.filter((m: string) => m !== moduleKey);

    void patchTenant(
      tenant.id,
      { enabledModules: nextModules },
      `Module ${enabled ? "Enabled" : "Disabled"}`,
      `${moduleKey} is now ${enabled ? "visible" : "hidden"} for ${tenant.name}.`,
    );
  };

  const handleDomainSwitch = (tenant: any, domainKey: string, applyDefaults: boolean) => {
    void patchTenant(
      tenant.id,
      { domainKey, applyDomainDefaults: applyDefaults },
      "Tenant Domain Updated",
      `${tenant.name} switched to ${domainKey}${applyDefaults ? " with domain presets & default modules" : ""}.`,
    );
  };

  const handleDeleteTenant = (tenant: any) => {
    if (tenant.id === 1) return;
    setPendingDeleteTenant(tenant);
  };

  const confirmDeleteTenant = async () => {
    if (!pendingDeleteTenant) return;
    const tenant = pendingDeleteTenant;
    try {
      const res = await fetch(`/api/super-admin/tenants/${tenant.id}`, {
        method: "DELETE",
        credentials: "include",
      });
      await parseJsonResponseSafely(res);
      setPendingDeleteTenant(null);
      setSelectedTenantId(1);
      await refetch();
      toast({ title: "Tenant Deleted", description: `${tenant.name} removed.` });
    } catch (err: any) {
      toast({
        title: "Unable to delete tenant",
        description: formatFriendlyErrorMessage(err, "Please try again."),
        variant: "destructive",
      });
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenantName.trim()) return;
    setCreatingTenant(true);
    setProvisionedCreds(null);
    const code = (newTenantCurrency || "USD").trim().toUpperCase();
    const sym = (newTenantSymbol || resolveCurrencySymbolForCode(code, newTenantLocale)).trim();
    try {
      const res = await fetch("/api/super-admin/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: newTenantName.trim(),
          domainKey: newTenantDomain,
          planTier: newTenantPlanTier,
          productTitle: newTenantProductTitle.trim() || "Turnkey 360°",
          enabledModules: Array.isArray(newTenantModules) ? newTenantModules : undefined,
          currency: code,
          currencySymbol: sym,
          locale: newTenantLocale.trim() || "en-US",
          timezone: newTenantTimezone.trim() || "UTC",
          taxConfig: {
            taxSystem: newTenantTaxLabel.trim() || "Tax",
            taxLabel: newTenantTaxLabel.trim() || "Tax",
            taxIdLabel: newTenantTaxIdLabel.trim() || "Tax ID",
            defaultTaxRate: Number(newTenantTaxRate) || 0,
            retentionRate: 5,
            countryCode: newTenantCountryCode === "CUSTOM" ? code.slice(0, 2) : newTenantCountryCode,
          },
          maxUsers: Number(newTenantMaxUsers) || 25,
          maxProjects: Number(newTenantMaxProjects) || 20,
          adminName: adminName.trim() || undefined,
          adminEmail: adminEmail.trim() || undefined,
          adminPassword: adminPassword || undefined,
        }),
      });
      const created = await parseJsonResponseSafely<any>(res);
      setNewTenantName("");
      setAdminName("");
      setAdminEmail("");
      setAdminPassword("");
      await refetch();
      if (created?.id) setSelectedTenantId(created.id);
      if (created?.initialAdmin?.temporaryPassword) {
        setProvisionedCreds({
          tenantName: created.name,
          email: created.initialAdmin.email,
          temporaryPassword: created.initialAdmin.temporaryPassword,
        });
      }
      toast({
        title: "Tenant Provisioned",
        description: `${created.name} (${created.currency}) onboarded under ${created.domainKey}.`,
      });
    } catch (err: any) {
      toast({ title: "Creation failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    } finally {
      setCreatingTenant(false);
    }
  };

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
          localStorage.setItem("kanak_pwa_active_role", switched.activeRole || "admin");
          window.dispatchEvent(new Event("kanak_auth_changed"));
        } catch {}
      }
      await queryClient.invalidateQueries();
      toast({ title: "Tenant Workspace Loaded", description: "Navigation, currency, and domain labels updated." });
      setLocation("/");
    } catch (err: any) {
      toast({ title: "Switch failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    }
  };

  const handleCreateErpProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newErpName.trim()) return;
    setSavingErp(true);
    try {
      const res = await fetch("/api/erp/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: newErpName.trim(),
          format: newErpFormat,
          providerType: newErpWebhook.trim() ? "webhook" : "generic",
          webhookUrl: newErpWebhook.trim() || null,
        }),
      });
      await parseJsonResponseSafely(res);
      setNewErpName("");
      setNewErpWebhook("");
      await Promise.all([refetch(), refetchErp()]);
      toast({ title: "ERP Profile Added" });
    } catch (err: any) {
      toast({ title: "Failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingErp(false);
    }
  };

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 text-white p-5 rounded-2xl border border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight">SaaS Product Admin Console</h1>
            <p className="text-xs text-slate-300">
              Control multi-tenant lifecycle, quotas, currency/tax locales, 8 industry domains, and generic ERP connectors
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </Button>
          {activeTenant && (
            <Button
              size="sm"
              className="gap-1.5 text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
              onClick={() => void handlePreviewTenant(activeTenant.id)}
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open Workspace
            </Button>
          )}
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Tenants</p><p className="text-2xl font-black">{overview?.stats?.totalTenants ?? 0}</p><p className="text-[11px] text-muted-foreground mt-0.5">{overview?.stats?.activeTenants ?? 0} active · {overview?.stats?.suspendedTenants ?? 0} suspended</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Domains</p><p className="text-2xl font-black">{overview?.stats?.totalDomains ?? 0}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Workspace Users</p><p className="text-2xl font-black">{overview?.stats?.totalUsers ?? 0}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Total Projects</p><p className="text-2xl font-black">{overview?.stats?.totalProjects ?? 0}</p></CardContent></Card>
      </div>

      {provisionedCreds && (
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" /> Initial Tenant Admin Credentials ({provisionedCreds.tenantName})
              </p>
              <p className="text-xs font-mono">
                Email: <strong>{provisionedCreds.email}</strong> · Temp Password: <strong>{provisionedCreds.temporaryPassword}</strong>
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5 text-xs shrink-0"
              onClick={() => {
                void navigator.clipboard?.writeText(`Email: ${provisionedCreds.email}\nPassword: ${provisionedCreds.temporaryPassword}`);
                toast({ title: "Credentials copied" });
              }}
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid grid-cols-4 w-full max-w-2xl">
          <TabsTrigger value="modules" className="gap-1.5 text-xs"><Building2 className="w-3.5 h-3.5" /> Tenants &amp; Modules</TabsTrigger>
          <TabsTrigger value="domains" className="gap-1.5 text-xs"><Layers className="w-3.5 h-3.5" /> Industry Domains</TabsTrigger>
          <TabsTrigger value="erp" className="gap-1.5 text-xs"><Database className="w-3.5 h-3.5" /> Generic ERP</TabsTrigger>
          <TabsTrigger value="audit" className="gap-1.5 text-xs"><History className="w-3.5 h-3.5" /> Audit Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="modules" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold">Select Organization / Tenant</CardTitle>
                <CardDescription className="text-xs">Manage status, quotas, currency/tax config, and real-time module access.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {tenants.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTenantId(t.id)}
                      className={`px-3 py-2 rounded-xl border text-left text-xs transition-all ${
                        activeTenant?.id === t.id
                          ? "border-primary bg-primary/10 font-bold"
                          : "border-border bg-card hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>{t.name}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">{t.domainKey}</Badge>
                        {t.status === "suspended" && (
                          <Badge variant="destructive" className="text-[9px] px-1">Suspended</Badge>
                        )}
                      </div>
                      <span className="text-[10px] text-muted-foreground block mt-0.5">
                        {t.currency || "INR"} · Users {t.userCount}/{t.maxUsers ?? 25} · Projects {t.projectCount ?? 0}/{t.maxProjects ?? 20}
                      </span>
                    </button>
                  ))}
                </div>

                {activeTenant && (
                  <div className="pt-3 border-t space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                      <div className="flex items-center gap-2 text-xs">
                        <Badge variant={activeTenant.status === "suspended" ? "destructive" : "default"} className="text-[10px] uppercase">
                          {activeTenant.status || "active"}
                        </Badge>
                        <span className="text-muted-foreground">
                          Currency: <strong>{activeTenant.currency || "INR"} ({activeTenant.currencySymbol || "₹"})</strong> ·
                          Tax: <strong>{activeTenant.taxConfigJson?.taxLabel || "GST"} ({activeTenant.taxConfigJson?.defaultTaxRate ?? 18}%)</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant={activeTenant.status === "suspended" ? "default" : "outline"}
                          className="h-7 text-[11px] gap-1"
                          disabled={activeTenant.id === 1 && activeTenant.status !== "suspended"}
                          onClick={() =>
                            void patchTenant(
                              activeTenant.id,
                              { status: activeTenant.status === "suspended" ? "active" : "suspended" },
                              activeTenant.status === "suspended" ? "Tenant Activated" : "Tenant Suspended",
                            )
                          }
                        >
                          {activeTenant.status === "suspended" ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                          {activeTenant.status === "suspended" ? "Activate" : "Suspend"}
                        </Button>
                        {activeTenant.id !== 1 && (
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 text-[11px] gap-1"
                            onClick={() => void handleDeleteTenant(activeTenant)}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs">Active Industry Domain</Label>
                        <select
                          value={activeTenant.domainKey}
                          onChange={(e) => void handleDomainSwitch(activeTenant, e.target.value, false)}
                          className="w-full h-9 px-2.5 rounded-lg border bg-background text-xs font-semibold"
                        >
                          {domains.map((d) => (
                            <option key={d.domainKey} value={d.domainKey}>{d.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Product Title</Label>
                        <Input
                          defaultValue={activeTenant.productTitle}
                          key={`title-${activeTenant.id}-${activeTenant.productTitle}`}
                          onBlur={(e) => {
                            if (e.target.value.trim() && e.target.value !== activeTenant.productTitle) {
                              void patchTenant(activeTenant.id, { productTitle: e.target.value.trim(), tagline: activeTenant.tagline || "" }, "Workspace Branding Saved");
                            }
                          }}
                          className="h-9 text-xs"
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 text-xs"
                        onClick={() => void handleDomainSwitch(activeTenant, activeTenant.domainKey, true)}
                      >
                        Apply Domain Defaults
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
                      <div className="space-y-1">
                        <Label className="text-xs">Country / Region Preset</Label>
                        <select
                          value={
                            COUNTRY_CURRENCY_PRESETS.find((c) => c.currency === activeTenant.currency && c.locale === activeTenant.locale)?.countryCode ||
                            COUNTRY_CURRENCY_PRESETS.find((c) => c.currency === activeTenant.currency)?.countryCode ||
                            "CUSTOM"
                          }
                          onChange={(e) => {
                            const preset = COUNTRY_CURRENCY_PRESETS.find((c) => c.countryCode === e.target.value);
                            if (!preset) return;
                            void patchTenant(
                              activeTenant.id,
                              {
                                currency: preset.currency,
                                currencySymbol: preset.symbol,
                                locale: preset.locale,
                                timezone: preset.timezone,
                                taxConfig: {
                                  ...(activeTenant.taxConfigJson || {}),
                                  taxSystem: preset.taxSystem,
                                  taxLabel: preset.taxLabel,
                                  taxIdLabel: preset.taxIdLabel,
                                  defaultTaxRate: preset.defaultTaxRate,
                                  countryCode: preset.countryCode,
                                },
                              },
                              "Country & Currency Updated",
                              `${activeTenant.name} configured for ${preset.countryName} (${preset.currency} ${preset.symbol})`,
                            );
                          }}
                          className="w-full h-9 px-2.5 rounded-lg border bg-background text-xs font-semibold"
                        >
                          {COUNTRY_CURRENCY_PRESETS.map((c) => (
                            <option key={c.countryCode} value={c.countryCode}>{c.countryName} ({c.currency} {c.symbol})</option>
                          ))}
                          <option value="CUSTOM">Custom ISO Currency / Country</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Currency ISO + Symbol</Label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <Input
                            defaultValue={activeTenant.currency || "INR"}
                            key={`cur-${activeTenant.id}-${activeTenant.currency}`}
                            maxLength={6}
                            placeholder="USD"
                            onBlur={(e) => {
                              const code = e.target.value.trim().toUpperCase();
                              if (code && code !== activeTenant.currency) {
                                void patchTenant(
                                  activeTenant.id,
                                  { currency: code, currencySymbol: resolveCurrencySymbolForCode(code, activeTenant.locale || "en-US") },
                                  "Currency Code Updated",
                                );
                              }
                            }}
                            className="h-9 text-xs font-mono uppercase"
                          />
                          <Input
                            defaultValue={activeTenant.currencySymbol || "₹"}
                            key={`sym-${activeTenant.id}-${activeTenant.currencySymbol}`}
                            maxLength={8}
                            placeholder="$"
                            onBlur={(e) => {
                              const sym = e.target.value.trim();
                              if (sym && sym !== activeTenant.currencySymbol) {
                                void patchTenant(activeTenant.id, { currencySymbol: sym }, "Currency Symbol Updated");
                              }
                            }}
                            className="h-9 text-xs text-center font-bold"
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Max Users Quota</Label>
                        <Input
                          type="number"
                          min={1}
                          defaultValue={activeTenant.maxUsers ?? 25}
                          key={`maxU-${activeTenant.id}-${activeTenant.maxUsers}`}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (v > 0 && v !== activeTenant.maxUsers) {
                              void patchTenant(activeTenant.id, { maxUsers: v }, "User Quota Updated");
                            }
                          }}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Max Projects Quota</Label>
                        <Input
                          type="number"
                          min={1}
                          defaultValue={activeTenant.maxProjects ?? 20}
                          key={`maxP-${activeTenant.id}-${activeTenant.maxProjects}`}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (v > 0 && v !== activeTenant.maxProjects) {
                              void patchTenant(activeTenant.id, { maxProjects: v }, "Project Quota Updated");
                            }
                          }}
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {moduleCatalog.map((mod) => {
                        const enabled = Array.isArray(activeTenant.enabledModules) && activeTenant.enabledModules.includes(mod.key);
                        return (
                          <div key={mod.key} className="p-3 rounded-xl border bg-card flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">{mod.label}</p>
                              <p className="text-[10px] text-muted-foreground line-clamp-2 mt-0.5">{mod.description}</p>
                            </div>
                            <Switch
                              checked={enabled}
                              onCheckedChange={(checked) => handleToggleModule(activeTenant, mod.key, checked)}
                            />
                          </div>
                        );
                      })}
                    </div>

                    {/* Per-Tenant Roles & Module Permissions */}
                    <div className="pt-3 border-t space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" /> Tenant Roles &amp; Module Permissions
                          </h4>
                          <p className="text-[11px] text-muted-foreground">
                            Configure Web &amp; Mobile access per role inside {activeTenant.name}.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {tenantRoles.map((r: any) => {
                          const isEditing = editingRole?.id === r.id;
                          return (
                            <div
                              key={r.id}
                              className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                                isEditing ? "border-primary bg-primary/5" : "bg-muted/20"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-bold truncate">{r.name}</p>
                                <p className="text-[10px] text-muted-foreground">
                                  {(r.permissions || []).includes("all")
                                    ? "Full Access (All Modules)"
                                    : `${(r.permissions || []).length} permission(s)`} · {r.userCount ?? 0} user(s)
                                </p>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] shrink-0"
                                disabled={r.key === "admin"}
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingRole(null);
                                  } else {
                                    setEditingRole(r);
                                    setEditingRolePerms(Array.isArray(r.permissions) ? r.permissions : []);
                                  }
                                }}
                              >
                                {r.key === "admin" ? "Full" : isEditing ? "Close" : "Configure"}
                              </Button>
                            </div>
                          );
                        })}
                      </div>

                      {editingRole && (
                        <div className="p-3.5 rounded-xl border border-primary/30 bg-card space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold">
                                Permissions for {editingRole.name} ({editingRole.key})
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Applies immediately across both Web SideNav and Mobile App Menu.
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingRole(null)}>
                                Cancel
                              </Button>
                              <Button size="sm" disabled={savingRolePerms} className="h-7 text-xs" onClick={() => void handleSaveTenantRolePerms()}>
                                {savingRolePerms ? "Saving..." : "Save Permissions"}
                              </Button>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                            {availablePerms
                              .filter((p: any) => !p.moduleKey || !Array.isArray(activeTenant.enabledModules) || activeTenant.enabledModules.includes(p.moduleKey))
                              .map((perm: any) => {
                                const checked = editingRolePerms.includes("all") || editingRolePerms.includes(perm.key);
                                return (
                                  <label
                                    key={perm.key}
                                    className="flex items-start gap-2 p-2 rounded-lg border bg-muted/20 cursor-pointer text-[11px]"
                                  >
                                    <Checkbox
                                      checked={checked}
                                      onCheckedChange={(val) => {
                                        const isOn = Boolean(val);
                                        setEditingRolePerms((prev) => {
                                          const base = prev.filter((x) => x !== "all");
                                          return isOn ? Array.from(new Set([...base, perm.key])) : base.filter((x) => x !== perm.key);
                                        });
                                      }}
                                    />
                                    <div className="min-w-0">
                                      <p className="font-semibold leading-tight">{perm.label}</p>
                                      <p className="text-[10px] text-muted-foreground">{perm.module}</p>
                                    </div>
                                  </label>
                                );
                              })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Atomic Tenant Onboarding Form */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-primary" /> Onboard New Tenant
                </CardTitle>
                <CardDescription className="text-xs">
                  Configure domain, plan, modules, currency, tax &amp; initial Admin.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateTenant} className="space-y-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Company / Tenant Name *</Label>
                    <Input
                      placeholder="e.g. Studio Oak Interiors"
                      value={newTenantName}
                      onChange={(e) => setNewTenantName(e.target.value)}
                      required
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Industry Domain</Label>
                      <select
                        value={newTenantDomain}
                        onChange={(e) => {
                          const domKey = e.target.value;
                          setNewTenantDomain(domKey);
                          const dom = domains.find((d) => d.domainKey === domKey);
                          if (dom?.defaultModules) {
                            setNewTenantModules([...dom.defaultModules]);
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg border bg-background text-xs font-medium"
                      >
                        {domains.map((d) => (
                          <option key={d.domainKey} value={d.domainKey}>{d.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Plan Tier</Label>
                      <select
                        value={newTenantPlanTier}
                        onChange={(e) => setNewTenantPlanTier(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg border bg-background text-xs font-medium"
                      >
                        <option value="enterprise">Enterprise</option>
                        <option value="growth">Growth</option>
                        <option value="starter">Starter</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Workspace Product Title</Label>
                    <Input
                      placeholder="Turnkey 360°"
                      value={newTenantProductTitle}
                      onChange={(e) => setNewTenantProductTitle(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs">Enabled Modules ({(newTenantModules || []).length}/{moduleCatalog.length})</Label>
                      <div className="flex items-center gap-2 text-[10px]">
                        <button
                          type="button"
                          className="text-primary font-semibold hover:underline"
                          onClick={() => setNewTenantModules(moduleCatalog.map((m) => m.key))}
                        >
                          All
                        </button>
                        <button
                          type="button"
                          className="text-muted-foreground hover:underline"
                          onClick={() => {
                            const dom = domains.find((d) => d.domainKey === newTenantDomain);
                            setNewTenantModules([...(dom?.defaultModules || [])]);
                          }}
                        >
                          Defaults
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-lg border bg-muted/20">
                      {moduleCatalog.map((mod) => {
                        const checked = (newTenantModules || []).includes(mod.key);
                        return (
                          <label key={mod.key} className="flex items-center gap-1.5 text-[11px] cursor-pointer truncate">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(val) => {
                                const on = Boolean(val);
                                setNewTenantModules((prev) => {
                                  const base = prev || [];
                                  return on ? Array.from(new Set([...base, mod.key])) : base.filter((k) => k !== mod.key);
                                });
                              }}
                            />
                            <span className="truncate">{mod.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Country / Region Preset</Label>
                    <select
                      value={newTenantCountryCode}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewTenantCountryCode(val);
                        const preset = COUNTRY_CURRENCY_PRESETS.find((c) => c.countryCode === val);
                        if (preset) {
                          setNewTenantCurrency(preset.currency);
                          setNewTenantSymbol(preset.symbol);
                          setNewTenantLocale(preset.locale);
                          setNewTenantTimezone(preset.timezone);
                          setNewTenantTaxLabel(preset.taxLabel);
                          setNewTenantTaxIdLabel(preset.taxIdLabel);
                          setNewTenantTaxRate(String(preset.defaultTaxRate));
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border bg-background text-xs font-medium"
                    >
                      {COUNTRY_CURRENCY_PRESETS.map((c) => (
                        <option key={c.countryCode} value={c.countryCode}>{c.countryName} — {c.currency} ({c.symbol})</option>
                      ))}
                      <option value="CUSTOM">Custom Country / Any ISO Currency</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Currency ISO</Label>
                      <Input
                        value={newTenantCurrency}
                        onChange={(e) => {
                          const code = e.target.value.toUpperCase();
                          setNewTenantCurrency(code);
                          if (code.length === 3) {
                            setNewTenantSymbol(resolveCurrencySymbolForCode(code, newTenantLocale));
                          }
                        }}
                        placeholder="JPY"
                        maxLength={6}
                        className="h-9 text-xs font-mono uppercase"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Symbol</Label>
                      <Input
                        value={newTenantSymbol}
                        onChange={(e) => setNewTenantSymbol(e.target.value)}
                        placeholder="¥"
                        maxLength={8}
                        className="h-9 text-xs text-center font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Default Tax %</Label>
                      <Input
                        type="number"
                        step="0.5"
                        value={newTenantTaxRate}
                        onChange={(e) => setNewTenantTaxRate(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Locale &amp; Tax Label</Label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <Input value={newTenantLocale} onChange={(e) => setNewTenantLocale(e.target.value)} placeholder="en-US" className="h-9 text-xs font-mono" />
                        <Input value={newTenantTaxLabel} onChange={(e) => setNewTenantTaxLabel(e.target.value)} placeholder="VAT" className="h-9 text-xs" />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Timezone</Label>
                      <Input value={newTenantTimezone} onChange={(e) => setNewTenantTimezone(e.target.value)} placeholder="UTC" className="h-9 text-xs font-mono" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">Max Users</Label>
                      <Input type="number" min={1} value={newTenantMaxUsers} onChange={(e) => setNewTenantMaxUsers(e.target.value)} className="h-9 text-xs" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Max Projects</Label>
                      <Input type="number" min={1} value={newTenantMaxProjects} onChange={(e) => setNewTenantMaxProjects(e.target.value)} className="h-9 text-xs" />
                    </div>
                  </div>
                  <div className="pt-2 border-t space-y-2">
                    <p className="text-[11px] font-semibold text-muted-foreground uppercase">Initial Tenant Admin (Optional)</p>
                    <Input placeholder="Admin Full Name" value={adminName} onChange={(e) => setAdminName(e.target.value)} className="h-9 text-xs" />
                    <Input type="email" placeholder="admin@tenantcompany.com" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} className="h-9 text-xs" />
                    <Input type="password" placeholder="Leave blank to auto-generate strong password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <Button type="submit" size="sm" disabled={creatingTenant} className="w-full text-xs font-bold">
                    {creatingTenant ? "Provisioning..." : "Create Tenant Workspace"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="domains" className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {domains.map((dom) => {
            const blueprint = masterSummaries.find((m) => m.domainKey === dom.domainKey);
            return (
              <Card key={dom.domainKey}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-bold">{dom.label}</CardTitle>
                    <Badge variant="secondary" className="text-[10px] font-mono">{dom.domainKey}</Badge>
                  </div>
                  <CardDescription className="text-xs">{dom.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(dom.terminology || {}).map(([k, v]) => (
                      <Badge key={k} variant="outline" className="text-[10px]">
                        {k.replace("Label", "")}: <strong>{String(v)}</strong>
                      </Badge>
                    ))}
                  </div>
                  {blueprint && (
                    <div className="rounded-lg border bg-muted/40 p-2.5 space-y-1.5 text-[11px]">
                      <div className="flex flex-wrap gap-1.5 font-semibold text-foreground">
                        <Badge variant="secondary" className="text-[10px]">
                          {blueprint.taskTemplateCount} Templates ({blueprint.totalTemplateTasks} Tasks)
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {blueprint.cpmTaskCount} CPM Nodes
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {blueprint.bimZoneCount} BIM Space Zones
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {blueprint.itpCount} ITP Checklists
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {blueprint.boqItemCount} BOQ Norms
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        <strong>BIM Twin:</strong> {blueprint.bimModelTitle}
                      </p>
                      <p className="text-muted-foreground">
                        <strong>CPM Trades:</strong> {(blueprint.cpmTrades || []).join(", ")}
                      </p>
                      <p className="text-muted-foreground">
                        <strong>Zone Metrics:</strong> {(blueprint.bimMetricLabels || []).join(" · ")}
                      </p>
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Default Modules ({(dom.defaultModules || []).length}): {(dom.defaultModules || []).join(", ")}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="erp" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-2.5">
            {erpProfiles.map((prof) => (
              <Card key={prof.id}>
                <CardContent className="p-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold">{prof.name}</p>
                      <Badge variant="outline" className="text-[10px] uppercase">{prof.format}</Badge>
                      {prof.isDefault && (
                        <Badge className="text-[10px] bg-emerald-600 text-white gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Default
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Provider: {prof.providerType} · Key: <span className="font-mono">{prof.profileKey}</span>
                    </p>
                    {prof.webhookUrl && (
                      <p className="text-[11px] font-mono text-primary truncate">{prof.webhookUrl}</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-bold">Add ERP Connector Profile</CardTitle>
              <CardDescription className="text-xs">Configure export formats or webhook targets without code changes.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateErpProfile} className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs">Profile Name</Label>
                  <Input
                    placeholder="e.g. SAP Business One Sync"
                    value={newErpName}
                    onChange={(e) => setNewErpName(e.target.value)}
                    required
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Payload Format</Label>
                  <select
                    value={newErpFormat}
                    onChange={(e) => setNewErpFormat(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg border bg-background text-xs font-medium"
                  >
                    <option value="json">Generic ERP JSON</option>
                    <option value="csv">Universal CSV</option>
                    <option value="xml">Universal UBL XML</option>
                    <option value="tally_xml">Tally Prime XML Adapter</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Webhook URL (Optional)</Label>
                  <Input
                    placeholder="https://erp.company.local/api/vouchers"
                    value={newErpWebhook}
                    onChange={(e) => setNewErpWebhook(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <Button type="submit" size="sm" disabled={savingErp} className="w-full text-xs font-bold">
                  {savingErp ? "Saving..." : "Save ERP Profile"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit" className="space-y-2.5">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold">Platform Governance Audit Trail</CardTitle>
              <CardDescription className="text-xs">Latest tenant provisioning, status, module, and authentication events.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground">No platform audit entries recorded yet.</p>
              ) : (
                auditLogs.map((log: any) => (
                  <div key={log.id} className="p-2.5 rounded-lg border bg-muted/30 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-primary">{log.action}</span>
                      <span className="text-muted-foreground ml-2">by {log.actorEmail}</span>
                      {log.targetTenantId && <Badge variant="outline" className="ml-2 text-[10px]">Tenant #{log.targetTenantId}</Badge>}
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {log.createdAt ? new Date(log.createdAt).toLocaleString() : ""}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {isLoading && <p className="text-xs text-muted-foreground">Loading SaaS metrics...</p>}

      <AlertDialog open={!!pendingDeleteTenant} onOpenChange={(open) => { if (!open) setPendingDeleteTenant(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Tenant Workspace?</AlertDialogTitle>
            <AlertDialogDescription>
              Delete tenant &ldquo;{pendingDeleteTenant?.name}&rdquo; and its workspace data? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteTenant} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete Tenant
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
