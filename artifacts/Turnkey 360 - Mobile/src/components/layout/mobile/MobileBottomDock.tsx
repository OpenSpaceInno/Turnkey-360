import { Link, useLocation } from "wouter";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { hasUserPermission, isRouteAllowedForRole, getEffectivePermissions } from "@/lib/role-navigation";
import {
  LayoutDashboard,
  Briefcase,
  Plus,
  CheckSquare,
  ShoppingCart,
  Calculator,
  Users,
  Menu,
  FileCheck,
  MessageSquare,
  Warehouse,
  ShieldCheck,
  ClipboardCheck,
  Award,
  Factory,
  Building2,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileBottomDockProps {
  onOpenActionSheet: () => void;
  onOpenMenuDrawer: () => void;
}

export function MobileBottomDock({
  onOpenActionSheet,
  onOpenMenuDrawer,
}: MobileBottomDockProps) {
  const [location] = useLocation();
  const { data: user } = useGetCurrentUser();
  const role = (user?.activeRole as string) || "engineer";
  const isPlatformConsoleMode = Boolean((user as any)?.isSuperAdmin && !(user as any)?.previewTenant);
  const { isModuleEnabled, terminology } = useTenantConfig();
  const projectLabelPlural = `${terminology.projectLabel || "Project"}s`;
  const perms = getEffectivePermissions(user);
  const enabledMods = (user as any)?.enabledModules;

  const canAccessProjects = isPlatformConsoleMode || (isModuleEnabled("projects") && isRouteAllowedForRole(role, "/projects", perms, enabledMods));

  const rawFourthTab = isPlatformConsoleMode
    ? { href: "/super-admin?tab=modules", label: "Tenants", Icon: Building2, mod: "projects" }
    : role === "admin" || role === "super_admin" || role === "project_manager"
      ? { href: "/approvals", label: "Approvals", Icon: FileCheck, mod: "tasks" }
      : role === "viewer"
        ? { href: "/communications", label: "Updates", Icon: MessageSquare, mod: "communications" }
        : role === "storekeeper"
          ? { href: "/procurement/stock", label: "Stock", Icon: Warehouse, mod: "procurement" }
          : role === "procurement_officer"
            ? { href: "/procurement/orders", label: "Orders", Icon: ShoppingCart, mod: "procurement" }
            : role === "accountant"
              ? { href: "/finance", label: "Ledger", Icon: Calculator, mod: "finance" }
              : role === "sales_manager"
                ? { href: "/leads", label: "Pipeline", Icon: Users, mod: "leads" }
                : role === "qa_engineer"
                  ? { href: "/tasks", label: "Quality", Icon: ShieldCheck, mod: "tasks" }
                  : role === "subcontractor"
                    ? { href: "/tasks", label: "Claims", Icon: ClipboardCheck, mod: "tasks" }
                    : role === "supervisor"
                      ? { href: "/tasks", label: "Muster", Icon: Users, mod: "tasks" }
                      : role === "engineer"
                        ? { href: "/tasks", label: "Tasks", Icon: CheckSquare, mod: "tasks" }
                        : hasUserPermission(user, ["workshop:view", "workshop:manage"]) && isModuleEnabled("workshop_production")
                          ? { href: "/workshop", label: "Workshop", Icon: Factory, mod: "workshop_production" }
                          : hasUserPermission(user, ["finance:ar_view", "finance:ap_view"]) && isModuleEnabled("finance")
                            ? { href: "/finance", label: "Ledger", Icon: Calculator, mod: "finance" }
                            : hasUserPermission(user, ["procurement:requests", "procurement:po", "stock:view"]) && isModuleEnabled("procurement")
                              ? { href: "/procurement", label: "Supply", Icon: ShoppingCart, mod: "procurement" }
                              : hasUserPermission(user, ["leads:view", "leads:create"]) && isModuleEnabled("leads")
                                ? { href: "/leads", label: "Pipeline", Icon: Users, mod: "leads" }
                                : { href: "/tasks", label: "Tasks", Icon: CheckSquare, mod: "tasks" };

  const fourthTab = (isPlatformConsoleMode || (isModuleEnabled(rawFourthTab.mod) && isRouteAllowedForRole(role, rawFourthTab.href.split("?")[0], perms, enabledMods)))
    ? rawFourthTab
    : { href: "/documents", label: "Files", Icon: FileCheck, mod: "documents" };

  const isHome = location === "/" || location === "/dashboard" || location === "/index.html" || location === "/m";
  const isProjects = location.startsWith("/projects");
  const isFourthActive =
    location.startsWith(fourthTab.href) ||
    (fourthTab.href === "/approvals" && location.startsWith("/tasks"));

  const FourthIcon = fourthTab.Icon;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 min-h-16 pt-1 pb-[max(env(safe-area-inset-bottom),6px)] bg-background/95 backdrop-blur-lg border-t border-border px-2 flex items-center justify-around shadow-lg">
      {/* 1. Home / Field Hub */}
      <Link
        href="/"
        className={cn(
          "flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors active:scale-95",
          isHome
            ? "text-primary font-bold"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <LayoutDashboard className={cn("w-5 h-5", isHome && "stroke-[2.5]")} />
        <span className="text-[10px] tracking-tight">Home</span>
      </Link>

      {/* 2. Projects */}
      {canAccessProjects ? (
        <Link
          href="/projects"
          className={cn(
            "flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors active:scale-95",
            isProjects
              ? "text-primary font-bold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <Briefcase className={cn("w-5 h-5", isProjects && "stroke-[2.5]")} />
          <span className="text-[10px] tracking-tight truncate max-w-[54px]">{projectLabelPlural}</span>
        </Link>
      ) : (
        <Link
          href="/notifications"
          className={cn(
            "flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors active:scale-95",
            location.startsWith("/notifications")
              ? "text-primary font-bold"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-[10px] tracking-tight">Alerts</span>
        </Link>
      )}

      {/* 3. Center Action / Portal Shortcut Button (FAB) */}
      <div className="relative -top-3 flex items-center justify-center">
        <button
          onClick={onOpenActionSheet}
          aria-label={role === "viewer" ? "Project Portal Shortcuts" : "Field Quick Actions"}
          className="w-13 h-13 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg shadow-primary/30 border-2 border-background active:scale-90 transition-transform"
        >
          {role === "viewer" ? (
            <Award className="w-6 h-6" />
          ) : (
            <Plus className="w-6 h-6 stroke-[3]" />
          )}
        </button>
      </div>

      {/* 4. Role-Aware Primary Queue */}
      <Link
        href={fourthTab.href}
        className={cn(
          "flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl transition-colors active:scale-95",
          isFourthActive
            ? "text-primary font-bold"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <FourthIcon className={cn("w-5 h-5", isFourthActive && "stroke-[2.5]")} />
        <span className="text-[10px] tracking-tight">{fourthTab.label}</span>
      </Link>

      {/* 5. Menu / More Drawer */}
      <button
        onClick={onOpenMenuDrawer}
        aria-label="Open App Menu and Roles"
        className="flex flex-col items-center justify-center gap-1 w-14 py-1 rounded-xl text-muted-foreground hover:text-foreground active:scale-95 transition-colors"
      >
        <Menu className="w-5 h-5" />
        <span className="text-[10px] tracking-tight">Menu</span>
      </button>
    </nav>
  );
}

