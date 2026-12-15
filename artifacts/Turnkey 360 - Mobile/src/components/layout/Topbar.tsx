import { Link, useLocation } from "wouter";
import { useGetCurrentUser, useSwitchRole, getGetCurrentUserQueryKey } from "@workspace/api-client-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  LogOut,
  Settings,
  User as UserIcon,
  Check,
  LayoutDashboard,
  ArrowLeftRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { ROLE_CONFIG, getEffectivePermissions, isRouteAllowedForRole } from "@/lib/role-navigation";
import { parseJsonResponseSafely, authFetch, clearUserSessionStorage } from "@/lib/authFetch";

function getBreadcrumbs(path: string) {
  if (path === "/") {
    return [{ label: "Dashboard", href: "/" }];
  }
  if (path.startsWith("/leads")) {
    return [
      { label: "Pre-Construction", href: "/leads" },
      { label: path.includes("/leads/") ? "Lead Details & BOQ" : "Sales Leads & Pipeline", href: path },
    ];
  }
  if (path.startsWith("/projects")) {
    return [
      { label: "Operations", href: "/projects" },
      { label: path.includes("/projects/") ? "Project Command Hub" : "Active Projects", href: path },
    ];
  }
  if (path.startsWith("/tasks")) {
    return [
      { label: "Execution", href: "/tasks" },
      { label: "Tasks & Gantt Schedule", href: "/tasks" },
    ];
  }
  if (path.startsWith("/finance")) {
    let sub = "Financial Overview";
    if (path.includes("/ar")) sub = "Client Billing (AR)";
    if (path.includes("/ap")) sub = "Vendor Invoicing (AP)";
    return [
      { label: "Finance & Accounts", href: "/finance" },
      { label: sub, href: path },
    ];
  }
  if (path.startsWith("/procurement")) {
    let sub = "Procurement Pipeline";
    if (path.includes("/orders")) sub = "Purchasing & Orders";
    if (path.includes("/stock")) sub = "Stock & Inventory";
    return [
      { label: "Supply Chain", href: "/procurement" },
      { label: sub, href: path },
    ];
  }
  if (path.startsWith("/settings")) {
    return [
      { label: "System", href: "/settings" },
      { label: "Settings & Administration", href: "/settings" },
    ];
  }
  if (path.startsWith("/communications")) {
    return [
      { label: "Collaboration", href: "/communications" },
      { label: "Communications Log", href: "/communications" },
    ];
  }
  if (path.startsWith("/meetings")) {
    return [
      { label: "Collaboration", href: "/meetings" },
      { label: "Site Meetings & Minutes", href: "/meetings" },
    ];
  }
  if (path.startsWith("/documents")) {
    return [
      { label: "Repository", href: "/documents" },
      { label: "Document Management", href: "/documents" },
    ];
  }
  if (path.startsWith("/notifications")) {
    return [
      { label: "System", href: "/notifications" },
      { label: "Notification Center", href: "/notifications" },
    ];
  }
  if (path.startsWith("/audit-logs")) {
    return [
      { label: "Governance", href: "/audit-logs" },
      { label: "Audit Trail", href: "/audit-logs" },
    ];
  }
  if (path.startsWith("/workshop")) {
    return [
      { label: "Production", href: "/workshop" },
      { label: "Workshop Floor", href: "/workshop" },
    ];
  }
  if (path.startsWith("/branches")) {
    return [
      { label: "Enterprise", href: "/branches" },
      { label: "Branch Operations", href: "/branches" },
    ];
  }
  if (path.startsWith("/approvals")) {
    return [
      { label: "Operations", href: "/tasks" },
      { label: "Approvals Queue", href: "/approvals" },
    ];
  }
  if (path.startsWith("/task-templates")) {
    return [
      { label: "Operations", href: "/tasks" },
      { label: "Work Templates", href: "/task-templates" },
    ];
  }
  if (path.startsWith("/super-admin")) {
    return [
      { label: "SaaS Platform", href: "/super-admin" },
      { label: "Product Admin Console", href: "/super-admin" },
    ];
  }
  return [{ label: "Workspace", href: path }];
}

interface TopbarProps {
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
  onOpenMobileNav?: () => void;
}

export function Topbar({ sidebarCollapsed, onToggleSidebar, onOpenMobileNav }: TopbarProps) {
  const { data: user } = useGetCurrentUser();
  const switchRole = useSwitchRole();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [location, setLocation] = useLocation();

  // Notifications count
  const { data: notifications = [] } = useQuery<any[]>({
    queryKey: ["/api/notifications"],
    queryFn: async () => {
      try {
        const res = await authFetch("/api/notifications");
        if (!res.ok) return [];
        return res.json();
      } catch {
        return [];
      }
    },
    refetchInterval: 30000,
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleRoleSwitch = (newRole: string) => {
    switchRole.mutate(
      { data: { role: newRole as any } },
      {
        onSuccess: (updated: any) => {
          if (updated) {
            if (updated.token) {
              try {
                localStorage.setItem("kanak_auth_token", String(updated.token));
              } catch {}
            }
            queryClient.setQueryData(getGetCurrentUserQueryKey(), updated);
          }
          window.dispatchEvent(new Event("kanak_auth_changed"));
          queryClient.invalidateQueries();
          toast({
            title: "Operational Role Switched",
            description: `Now viewing workspace as ${ROLE_CONFIG[newRole]?.label || newRole}.`,
          });
          if (!isRouteAllowedForRole(newRole, location, getEffectivePermissions(user), (user as any)?.enabledModules)) {
            setLocation("/");
          }
        },
      }
    );
  };

  const handleLogout = async () => {
    clearUserSessionStorage();
    try {
      await authFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore
    }
    queryClient.clear();
    toast({
      title: "Logged Out",
      description: "You have been safely signed out.",
    });
    setLocation("/login");
  };

  if (!user) return null;

  const activeRole = user.activeRole || "viewer";
  const currentRoleConfig = ROLE_CONFIG[activeRole] || {
    label: activeRole.replace("_", " "),
    icon: UserIcon,
    color: "text-muted-foreground",
    badgeClass: "bg-muted text-foreground border-border",
  };
  const RoleIcon = currentRoleConfig.icon;
  const breadcrumbs = getBreadcrumbs(location);
  const userExt = user as any;
  const isPreviewTenant = Boolean(userExt?.previewTenant);

  const handleExitTenantPreview = async () => {
    try {
      const res = await authFetch("/api/super-admin/exit-tenant", {
        method: "POST",
        credentials: "include",
      });
      const data = await parseJsonResponseSafely<any>(res);
      if (data?.token) {
        localStorage.setItem("kanak_auth_token", data.token);
        localStorage.setItem("kanak_current_tenant_id", "1");
        window.dispatchEvent(new Event("kanak_auth_changed"));
      }
      await queryClient.invalidateQueries();
      setLocation("/");
      toast({ title: "Exited Tenant Preview", description: "Returned to SaaS Product Control Plane." });
    } catch (err: any) {
      toast({ title: "Failed to exit preview", description: err.message, variant: "destructive" });
    }
  };

  return (
    <>
      <header className="h-16 border-b border-border/80 bg-card/90 backdrop-blur-md flex items-center justify-between px-3 sm:px-6 sticky top-0 z-30 transition-all">
        {/* Left: SideNav Open/Close Toggle + Dynamic Breadcrumb Trail */}
        <div className="flex items-center gap-2 text-sm min-w-0">
          {onOpenMobileNav && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onOpenMobileNav}
              data-testid="topbar-mobile-nav-toggle"
              className="lg:hidden h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
              aria-label="Open navigation menu"
              title="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </Button>
          )}
          {onToggleSidebar && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onToggleSidebar}
              data-testid="topbar-sidebar-toggle"
              className="hidden lg:inline-flex h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
              aria-label={sidebarCollapsed ? "Expand side navigation" : "Collapse side navigation"}
              title={sidebarCollapsed ? "Expand side navigation" : "Collapse side navigation"}
            >
              {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </Button>
          )}
          <Link href="/">
            <div className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
              <LayoutDashboard className="h-4 w-4" />
            </div>
          </Link>

          {breadcrumbs.map((crumb, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            return (
              <div key={crumb.label} className="flex items-center gap-1.5">
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                {isLast ? (
                  <span className="font-semibold text-foreground tracking-tight">
                    {crumb.label}
                  </span>
                ) : (
                  <Link href={crumb.href}>
                    <span className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer">
                      {crumb.label}
                    </span>
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        {/* Right: Role Persona, Notifications & User Menu */}
        <div className="flex items-center gap-3">
          {isPreviewTenant && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleExitTenantPreview()}
              className="h-9 text-xs gap-1.5 border-amber-400/50 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Preview: {userExt?.tenantName || "Tenant"} · Exit</span>
            </Button>
          )}
          {/* Active Role Selector Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={`h-9 px-3 gap-2 border shadow-2xs transition-all hover:bg-muted/60 ${currentRoleConfig.badgeClass}`}
              >
                <RoleIcon className={`h-4 w-4 ${currentRoleConfig.color}`} />
                <span className="font-semibold text-xs tracking-tight">
                  {currentRoleConfig.label}
                </span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60 ml-0.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 p-1.5">
              <DropdownMenuLabel className="text-xs text-muted-foreground uppercase tracking-wider py-1">
                Active Perspective
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="my-1" />
              {user.roles && user.roles.length > 0 ? (
                user.roles.map((roleKey) => {
                  const cfg = ROLE_CONFIG[roleKey] || {
                    label: roleKey.replace("_", " "),
                    icon: UserIcon,
                    color: "text-muted-foreground",
                  };
                  const Icon = cfg.icon;
                  const isActive = user.activeRole === roleKey;

                  return (
                    <DropdownMenuItem
                      key={roleKey}
                      onClick={() => handleRoleSwitch(roleKey)}
                      className={`flex items-center justify-between text-xs py-2 cursor-pointer rounded-md ${
                        isActive ? "bg-primary/10 font-semibold text-primary" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon className={`h-4 w-4 ${cfg.color}`} />
                        <span>{cfg.label}</span>
                      </div>
                      {isActive && <Check className="h-3.5 w-3.5 text-primary" />}
                    </DropdownMenuItem>
                  );
                })
              ) : (
                <DropdownMenuItem disabled className="text-xs">
                  No roles assigned
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Notifications Flyout */}
          <Button
            variant="ghost"
            size="icon"
            className="relative h-9 w-9 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
            onClick={() => setLocation("/notifications")}
            title="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Button>

          {/* User Profile Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="relative h-9 pl-2 pr-3 py-1 rounded-full flex items-center gap-2.5 hover:bg-muted/80 border border-transparent hover:border-border transition-all"
              >
                <Avatar className="h-7 w-7 border">
                  <AvatarImage src={user.avatarUrl || undefined} alt={user.name} />
                  <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
                    {user.name.charAt(0)}
                  </AvatarFallback>
                </Avatar>
                <div className="text-left hidden lg:block leading-tight">
                  <div className="text-xs font-semibold text-foreground line-clamp-1">
                    {user.name}
                  </div>
                  <div className="text-[10px] text-muted-foreground line-clamp-1">
                    {userExt.designation || currentRoleConfig.label}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground/70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 p-2" forceMount>
              <DropdownMenuLabel className="font-normal p-2">
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10 border">
                    <AvatarImage src={user.avatarUrl || undefined} alt={user.name} />
                    <AvatarFallback className="bg-primary/10 text-primary font-bold">
                      {user.name.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{user.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                    <Badge variant="outline" className={`text-[10px] px-1.5 py-0 mt-1 ${currentRoleConfig.badgeClass}`}>
                      {currentRoleConfig.label}
                    </Badge>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="my-1.5" />

              <DropdownMenuItem
                onClick={() => setLocation("/settings")}
                className="gap-2.5 text-xs py-2 cursor-pointer"
              >
                <Settings className="h-4 w-4 text-muted-foreground" />
                <span>Account Settings &amp; Password</span>
              </DropdownMenuItem>

              <DropdownMenuSeparator className="my-1.5" />

              <DropdownMenuItem
                onClick={handleLogout}
                className="gap-2.5 text-xs py-2 text-destructive focus:text-destructive cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
    </>
  );
}
