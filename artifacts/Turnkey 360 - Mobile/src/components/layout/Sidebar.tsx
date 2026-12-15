import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  LayoutDashboard,
  Users,
  Briefcase,
  CheckSquare,
  DollarSign,
  ShoppingCart,
  MessageSquare,
  Calendar,
  FileText,
  Bell,
  Settings,
  Shield,
  ShieldAlert,
  LayoutTemplate,
  Receipt,
  ShieldCheck,
  TrendingUp,
  ChevronDown,
  Warehouse,
  Layers,
  HardHat,
  LogOut,
  Building,
  Check,
  User as UserIcon,
  Database,
  History,
  Building2,
  ArrowLeftRight,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  useGetCurrentUser,
  useSwitchRole,
  getGetCurrentUserQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ROLE_CONFIG,
  ROLE_NAV_HREFS,
  getEffectivePermissions,
  hasUserPermission,
  isRouteAllowedForRole,
} from "@/lib/role-navigation";
import { clearUserSessionStorage, parseJsonResponseSafely } from "@/lib/authFetch";
import { TurnkeyLogo } from "@/components/common/TurnkeyLogo";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { buildTenantNavItems, getDomainSubtitle, type NavItem } from "@/lib/domain-blueprints";

interface SidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
}

export function Sidebar({
  collapsed = false,
  onToggleCollapse,
  mobileOpen = false,
  onMobileOpenChange,
}: SidebarProps = {}) {
  const [location, setLocation] = useLocation();
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const { data: user } = useGetCurrentUser();
  const switchRole = useSwitchRole();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const role = (user?.activeRole as string) ?? "viewer";
  const isSuperAdmin = Boolean((user as any)?.isSuperAdmin || role === "super_admin");
  const isPreviewTenant = Boolean((user as any)?.previewTenant);
  const isPlatformConsoleMode = isSuperAdmin && !isPreviewTenant;
  const { isModuleEnabled, domainKey, terminology, navConfig, enabledModules: tenantEnabledModules } = useTenantConfig();
  const tenantName = (user as any)?.tenantName as string | undefined;
  const permissions = getEffectivePermissions(user);
  const enabledModules = ((user as any)?.enabledModules as string[] | undefined) ?? tenantEnabledModules;
  const allowedHrefs = new Set(ROLE_NAV_HREFS[role] ?? []);

  const dynamicNavItems = buildTenantNavItems({ domainKey, terminology, navConfig });

  // Dedicated SaaS Platform Control Navigation when operating at Product Admin level
  const platformNavItems: NavItem[] = [
    { name: "SaaS Dashboard", href: "/", icon: LayoutDashboard, section: "SaaS Control Plane" },
    { name: "Tenants & Modules", href: "/super-admin?tab=modules", icon: Building2, section: "SaaS Control Plane" },
    { name: "Industry Domains", href: "/super-admin?tab=domains", icon: Layers, section: "SaaS Control Plane" },
    { name: "Generic ERP", href: "/super-admin?tab=erp", icon: Database, section: "SaaS Control Plane" },
    { name: "Platform Audit", href: "/super-admin?tab=audit", icon: History, section: "SaaS Control Plane" },
  ];

  // Robust hierarchical filtering: allow parent if module enabled AND (parent href allowed OR any child allowed)
  const navigation = isPlatformConsoleMode
    ? platformNavItems
    : dynamicNavItems.map((item) => {
        if (item.moduleKey && !isModuleEnabled(item.moduleKey)) {
          return null;
        }
        if (!item.children) {
          return isRouteAllowedForRole(role, item.href, permissions, enabledModules) ? item : null;
        }
        const allowedChildren = item.children.filter((sub) =>
          (!sub.moduleKey || isModuleEnabled(sub.moduleKey)) &&
          isRouteAllowedForRole(role, sub.href, permissions, enabledModules)
        );
        if (allowedChildren.length === 0 && !isRouteAllowedForRole(role, item.href, permissions, enabledModules)) {
          return null;
        }
        return {
          ...item,
          href: isRouteAllowedForRole(role, item.href, permissions, enabledModules)
            ? item.href
            : (allowedChildren[0]?.href ?? item.href),
          children: allowedChildren,
        };
      }).filter((item): item is NavItem => item !== null);

  const navSections = navigation.reduce<Array<{ section: string; items: NavItem[] }>>((acc, item) => {
    const sectionName = item.section || "Workspace";
    const existing = acc.find((g) => g.section === sectionName);
    if (existing) {
      existing.items.push(item);
    } else {
      acc.push({ section: sectionName, items: [item] });
    }
    return acc;
  }, []);

  const canManageAdmin = role === "admin" || isSuperAdmin;
  const secondaryNavigation: NavItem[] = isPlatformConsoleMode
    ? [
        { name: "Notifications", href: "/notifications", icon: Bell },
      ]
    : [
        { name: "Notifications", href: "/notifications", icon: Bell },
        ...(allowedHrefs.has("/settings") || !ROLE_NAV_HREFS[role]
          ? [
              {
                name: canManageAdmin ? "Settings & Admin" : "Profile & Settings",
                href: "/settings",
                icon: Settings,
              },
            ]
          : []),
        ...(canManageAdmin || hasUserPermission(user, ["branches:manage", "company:configure"])
          ? (isModuleEnabled("branches") ? [{ name: "Branch Operations", href: "/branches", icon: Building }] : [])
          : []),
        ...(canManageAdmin || hasUserPermission(user, ["users:manage", "roles:manage"])
          ? [{ name: "Admin Console", href: "/admin", icon: Shield }]
          : []),
        ...(canManageAdmin || hasUserPermission(user, ["audit:view"])
          ? (isModuleEnabled("audit") ? [{ name: "Audit Logs", href: "/audit-logs", icon: ShieldAlert }] : [])
          : []),
        ...(isSuperAdmin
          ? [{ name: "SaaS Product Admin", href: "/super-admin", icon: Layers }]
          : []),
      ];

  const handleExitTenantPreview = async () => {
    try {
      const res = await fetch("/api/super-admin/exit-tenant", {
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
      toast({ title: "Returned to SaaS Control Plane" });
    } catch (err: any) {
      toast({ title: "Could not exit preview", description: err.message, variant: "destructive" });
    }
  };

  const handleRoleSwitch = (newRole: string) => {
    switchRole.mutate(
      { data: { role: newRole as any } },
      {
        onSuccess: (updatedUser: any) => {
          if (updatedUser) {
            if (updatedUser.token) {
              try {
                localStorage.setItem("kanak_auth_token", String(updatedUser.token));
              } catch {}
            }
            queryClient.setQueryData(getGetCurrentUserQueryKey(), updatedUser);
          }
          window.dispatchEvent(new Event("kanak_auth_changed"));
          queryClient.invalidateQueries();
          toast({
            title: "Role Perspective Switched",
            description: `Sidebar and workspace now filtered as ${ROLE_CONFIG[newRole]?.label || newRole}.`,
          });

          // Redirect if current route is not allowed in new role
          if (!isRouteAllowedForRole(newRole, location, permissions, enabledModules)) {
            setLocation("/");
          }
        },
      }
    );
  };

  const handleLogout = async () => {
    clearUserSessionStorage();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    queryClient.clear();
    toast({
      title: "Signed Out",
      description: "You have successfully signed out.",
    });
    setLocation("/login");
  };

  const userExt = user as any;
  const currentRoleConfig = ROLE_CONFIG[role] || {
    label: role.replace("_", " "),
    shortLabel: role,
    icon: UserIcon,
    color: "text-muted-foreground",
    badgeClass: "bg-muted text-foreground border-border",
    description: "",
  };
  const RoleIcon = currentRoleConfig.icon;

  // Auto-close tablet/mobile drawer on route navigation
  useEffect(() => {
    onMobileOpenChange?.(false);
  }, [location]);

  const toggleGroup = (name: string, currentExpanded: boolean) => {
    setExpandedGroups((prev) => ({ ...prev, [name]: !currentExpanded }));
  };

  const renderSidebarBody = (isCompact: boolean, isDrawer = false) => (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground select-none">
      {/* Brand Header */}
      <div
        className={cn(
          "h-16 flex items-center border-b border-sidebar-border/60 shrink-0",
          isCompact ? "justify-center px-2" : "justify-between px-4",
        )}
      >
        {!isCompact && (
          <Link href="/" onClick={() => isDrawer && onMobileOpenChange?.(false)}>
            <div className="cursor-pointer group min-w-0">
              <TurnkeyLogo
                size="sm"
                subtitle={isPlatformConsoleMode ? "SaaS Control Plane" : getDomainSubtitle(domainKey)}
                inverted
              />
            </div>
          </Link>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {!isCompact && (
            <Badge
              variant="outline"
              className="text-[9px] px-1.5 py-0 border-sidebar-border bg-sidebar-accent/50 text-sidebar-foreground/70"
            >
              {isPlatformConsoleMode ? "SAAS" : "360°"}
            </Badge>
          )}
          {!isDrawer && onToggleCollapse && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              data-testid="sidebar-collapse-btn"
              className="h-7 w-7 text-sidebar-foreground/70 hover:text-white hover:bg-sidebar-accent/60 rounded-md"
              aria-label={isCompact ? "Open side navigation" : "Close side navigation"}
              title={isCompact ? "Open side navigation" : "Close side navigation"}
            >
              {isCompact ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </Button>
          )}
        </div>
      </div>

      {isPreviewTenant && !isCompact && (
        <div className="mx-3 mt-3 p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-[11px] space-y-1.5">
          <p className="font-semibold text-amber-200 truncate">Previewing: {tenantName}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void handleExitTenantPreview()}
            className="w-full h-7 text-[11px] font-bold gap-1"
          >
            <ArrowLeftRight className="w-3 h-3" /> Exit Tenant Preview
          </Button>
        </div>
      )}

      {/* Main Nav Scroll Area */}
      <div className={cn("flex-1 overflow-y-auto py-3 space-y-4", isCompact ? "px-2" : "px-3 space-y-5")}>
        {!isCompact && (
          <div className="flex items-center justify-between px-3">
            <span className="text-[10px] font-bold text-sidebar-foreground/40 uppercase tracking-widest">
              Workspace Menu
            </span>
            <span className="text-[9px] font-semibold text-primary/80 uppercase">
              {currentRoleConfig.shortLabel}
            </span>
          </div>
        )}

        {navSections.map((group) => (
          <div key={group.section} className="space-y-1">
            {!isCompact ? (
              <div className="text-[10px] font-bold text-sidebar-foreground/40 uppercase tracking-widest px-3">
                {group.section}
              </div>
            ) : (
              <div className="mx-2 border-t border-sidebar-border/40 my-1" />
            )}
            <nav className="space-y-0.5">
              {group.items.map((item) => {
                const isParentActive =
                  location === item.href ||
                  (item.href !== "/" && location.startsWith(item.href)) ||
                  Boolean(
                    item.children?.some(
                      (child) => location === child.href || (child.href !== "/" && location.startsWith(child.href)),
                    ),
                  );
                const hasChildren = Boolean(item.children && item.children.length > 0);
                const isExpanded = hasChildren && (expandedGroups[item.name] ?? isParentActive);

                return (
                  <div key={item.name} className="space-y-0.5">
                    <div
                      className={cn(
                        "flex items-center rounded-lg text-xs font-medium transition-all",
                        isCompact ? "justify-center" : "justify-between",
                        isParentActive
                          ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold shadow-2xs border-l-2 border-primary"
                          : "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                      )}
                    >
                      <Link
                        href={item.href}
                        onClick={() => {
                          if (hasChildren) {
                            setExpandedGroups((prev) => ({ ...prev, [item.name]: true }));
                          }
                          if (isDrawer) onMobileOpenChange?.(false);
                        }}
                        className={cn(
                          "flex items-center flex-1 min-w-0 cursor-pointer",
                          isCompact ? "justify-center p-2.5" : "gap-2.5 px-3 py-2",
                        )}
                        title={isCompact ? item.name : undefined}
                      >
                        <item.icon
                          className={cn(
                            "w-4 h-4 shrink-0 transition-colors",
                            isParentActive ? "text-primary" : "text-sidebar-foreground/50",
                          )}
                        />
                        {!isCompact && <span className="truncate">{item.name}</span>}
                      </Link>
                      {hasChildren && !isCompact && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleGroup(item.name, isExpanded);
                          }}
                          aria-label={isExpanded ? `Collapse ${item.name}` : `Expand ${item.name}`}
                          className="p-1.5 mr-1 rounded hover:bg-sidebar-accent/80 text-sidebar-foreground/50 hover:text-sidebar-foreground transition-colors"
                        >
                          <ChevronDown
                            className={cn(
                              "w-3.5 h-3.5 transition-transform duration-200",
                              isExpanded ? "rotate-0 text-primary" : "-rotate-90",
                            )}
                          />
                        </button>
                      )}
                    </div>

                    {hasChildren && !isCompact && isExpanded && (
                      <div className="ml-4 pl-2.5 border-l border-sidebar-border/60 space-y-0.5 my-1">
                        {item.children!.map((child) => {
                          const isChildActive =
                            location === child.href ||
                            (child.href !== "/" && location.startsWith(`${child.href}/`));
                          return (
                            <Link
                              key={child.name}
                              href={child.href}
                              onClick={() => isDrawer && onMobileOpenChange?.(false)}
                            >
                              <div
                                className={cn(
                                  "flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer",
                                  isChildActive
                                    ? "bg-primary/15 text-primary font-semibold"
                                    : "text-sidebar-foreground/65 hover:bg-sidebar-accent/40 hover:text-sidebar-foreground",
                                )}
                              >
                                <child.icon
                                  className={cn(
                                    "w-3 h-3 shrink-0",
                                    isChildActive ? "text-primary" : "text-sidebar-foreground/45",
                                  )}
                                />
                                <span className="truncate">{child.name}</span>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>
        ))}

        <div>
          {!isCompact ? (
            <div className="text-[10px] font-bold text-sidebar-foreground/40 uppercase tracking-widest mb-2 px-3">
              Administration
            </div>
          ) : (
            <div className="mx-2 border-t border-sidebar-border/40 mb-2" />
          )}
          <nav className="space-y-0.5">
            {secondaryNavigation.map((item) => {
              const isActive = location === item.href;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => isDrawer && onMobileOpenChange?.(false)}
                >
                  <div
                    title={isCompact ? item.name : undefined}
                    className={cn(
                      "flex items-center rounded-lg text-xs font-medium transition-all cursor-pointer",
                      isCompact ? "justify-center p-2.5" : "gap-2.5 px-3 py-2",
                      isActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold shadow-2xs border-l-2 border-primary"
                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
                    )}
                  >
                    <item.icon
                      className={cn(
                        "w-4 h-4 shrink-0 transition-colors",
                        isActive ? "text-primary" : "text-sidebar-foreground/50",
                      )}
                    />
                    {!isCompact && <span className="truncate">{item.name}</span>}
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* User Mini-Card Footer with Built-in Role & Persona Switching */}
      {user && (
        <div
          className={cn(
            "border-t border-sidebar-border/60 bg-sidebar-accent/30 shrink-0",
            isCompact ? "p-2 flex flex-col items-center gap-2" : "p-3 space-y-2",
          )}
        >
          {isCompact ? (
            <>
              <Avatar className="h-8 w-8 border border-sidebar-border shrink-0" title={user.name}>
                <AvatarImage src={user.avatarUrl || undefined} alt={user.name} />
                <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
                  {user.name.charAt(0)}
                </AvatarFallback>
              </Avatar>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                className="h-7 w-7 text-sidebar-foreground/60 hover:text-destructive hover:bg-destructive/10 rounded-md"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                {allowedHrefs.has("/settings") || !ROLE_NAV_HREFS[role] ? (
                  <Link href="/settings" onClick={() => isDrawer && onMobileOpenChange?.(false)}>
                    <div className="flex items-center gap-2.5 min-w-0 cursor-pointer group">
                      <Avatar className="h-8 w-8 border border-sidebar-border shrink-0">
                        <AvatarImage src={user.avatarUrl || undefined} alt={user.name} />
                        <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
                          {user.name.charAt(0)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate group-hover:text-primary transition-colors">
                          {user.name}
                        </div>
                        <div className="text-[10px] text-sidebar-foreground/60 truncate">
                          {userExt.designation || currentRoleConfig.label}
                        </div>
                      </div>
                    </div>
                  </Link>
                ) : (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar className="h-8 w-8 border border-sidebar-border shrink-0">
                      <AvatarImage src={user.avatarUrl || undefined} alt={user.name} />
                      <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
                        {user.name.charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{user.name}</div>
                      <div className="text-[10px] text-sidebar-foreground/60 truncate">
                        {userExt.designation || currentRoleConfig.label}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleLogout}
                    className="h-7 w-7 text-sidebar-foreground/60 hover:text-destructive hover:bg-destructive/10 rounded-md shrink-0"
                    title="Sign Out"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Quick Role Switcher Pill in Sidebar Footer */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md bg-sidebar-accent/60 hover:bg-sidebar-accent border border-sidebar-border/60 text-left transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <RoleIcon className={`h-3.5 w-3.5 shrink-0 ${currentRoleConfig.color}`} />
                      <span className="text-[11px] font-semibold text-white truncate group-hover:text-primary transition-colors">
                        {currentRoleConfig.label}
                      </span>
                    </div>
                    <ChevronDown className="h-3 w-3 text-sidebar-foreground/50 shrink-0 group-hover:text-sidebar-foreground" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-56 p-1.5 z-50">
                  <DropdownMenuLabel className="text-[10px] text-muted-foreground uppercase tracking-wider py-1">
                    Switch Active Perspective
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="my-1" />
                  {user.roles && user.roles.length > 0 ? (
                    user.roles.map((rKey: string) => {
                      const cfg = ROLE_CONFIG[rKey] || {
                        label: rKey.replace("_", " "),
                        icon: UserIcon,
                        color: "text-muted-foreground",
                      };
                      const Icon = cfg.icon;
                      const isActive = role === rKey;

                      return (
                        <DropdownMenuItem
                          key={rKey}
                          onClick={() => handleRoleSwitch(rKey)}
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
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible SideNav Rail (>= lg) */}
      <aside
        data-testid="desktop-sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        className={cn(
          "hidden lg:flex flex-col shrink-0 border-r border-sidebar-border/80 bg-sidebar shadow-sm transition-all duration-200 ease-in-out",
          collapsed ? "w-[68px]" : "w-64",
        )}
      >
        {renderSidebarBody(collapsed, false)}
      </aside>

      {/* Tablet & Mobile Slide-Over SideNav Drawer (< lg) */}
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent
          side="left"
          data-testid="mobile-sidebar-drawer"
          className="p-0 w-72 border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:hidden [&>button]:text-sidebar-foreground [&>button]:top-4 [&>button]:right-3"
        >
          <SheetTitle className="sr-only">Workspace Navigation</SheetTitle>
          {renderSidebarBody(false, true)}
        </SheetContent>
      </Sheet>
    </>
  );
}
