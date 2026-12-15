import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser } from "@workspace/api-client-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ROLE_CONFIG, getEffectivePermissions, getMobileMenuForRole } from "@/lib/role-navigation";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { buildTenantNavItems } from "@/lib/domain-blueprints";
import { clearUserSessionStorage } from "@/lib/authFetch";
import { cn } from "@/lib/utils";
import { User, LogOut, Shield, Building2, Layers, Database, History } from "lucide-react";

interface MobileRoleDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MobileRoleDrawer({ open, onOpenChange }: MobileRoleDrawerProps) {
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();

  const activeRole = user?.activeRole || "viewer";
  const roleMeta = ROLE_CONFIG[activeRole] || {
    label: "Team Member",
    shortLabel: "Staff",
  };
  const { domainKey, terminology, navConfig, enabledModules: tenantModules } = useTenantConfig();
  const domainNavByHref = new Map(
    buildTenantNavItems({ domainKey, terminology, navConfig }).map((n) => [n.href, n.name]),
  );
  const isPlatformConsoleMode = Boolean((user as any)?.isSuperAdmin && !(user as any)?.previewTenant);
  const rawVisibleItems = isPlatformConsoleMode
    ? [
        { href: "/", label: "SaaS Dashboard", icon: Shield },
        { href: "/super-admin?tab=modules", label: "Tenants & Modules", icon: Building2 },
        { href: "/super-admin?tab=domains", label: "Industry Domains", icon: Layers },
        { href: "/super-admin?tab=erp", label: "Generic ERP", icon: Database },
        { href: "/super-admin?tab=audit", label: "Platform Audit", icon: History },
      ]
    : getMobileMenuForRole(
        activeRole,
        getEffectivePermissions(user),
        (user as any)?.enabledModules ?? tenantModules,
      );
  const visibleItems = rawVisibleItems.map((item) => ({
    ...item,
    label: domainNavByHref.get(item.href) || item.label,
  }));

  const handleLogout = async () => {
    clearUserSessionStorage();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    queryClient.clear();
    onOpenChange(false);
    setLocation("/login");
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="rounded-t-2xl max-h-[85dvh] p-4 flex flex-col safe-area-pb">
        <SheetHeader className="text-left pb-3 border-b border-border shrink-0">
          <div className="flex items-center gap-3 pr-6">
            <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20 shrink-0">
              <User className="w-5 h-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-base font-bold truncate">
                {user?.name || "Turnkey 360° User"}
              </SheetTitle>
              <SheetDescription className="text-xs truncate text-muted-foreground">
                {user?.email || ""}
              </SheetDescription>
            </div>
            <Badge variant="secondary" className="text-[11px] font-semibold shrink-0">
              {roleMeta.shortLabel}
            </Badge>
          </div>
        </SheetHeader>

        {/* Persona-Specific App Menu Grid */}
        <div className="py-3 flex-1 overflow-y-auto min-h-0">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2.5">
            {roleMeta.label} Menu
          </p>
          <div className="grid grid-cols-2 gap-2">
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/"
                  ? location === "/"
                  : location === item.href || location.startsWith(`${item.href}/`);
              return (
                <Link key={item.href} href={item.href}>
                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    className={cn(
                      "w-full flex items-center gap-2.5 p-3 rounded-xl border text-left transition-colors active:scale-[0.98]",
                      isActive
                        ? "border-primary bg-primary/10"
                        : "border-border bg-card hover:bg-muted/50"
                    )}
                  >
                    <div
                      className={cn(
                        "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                        isActive ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary"
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-xs font-semibold text-foreground leading-tight">
                      {item.label}
                    </span>
                  </button>
                </Link>
              );
            })}
          </div>
        </div>

        {/* Sign Out */}
        <div className="pt-3 border-t border-border shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleLogout}
            className="w-full text-destructive border-destructive/30 hover:bg-destructive/10 rounded-xl h-11 text-sm font-semibold flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
