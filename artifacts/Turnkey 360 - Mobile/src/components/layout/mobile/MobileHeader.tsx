import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser, useListNotifications } from "@workspace/api-client-react";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ROLE_CONFIG } from "@/lib/role-navigation";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { TurnkeyMark } from "@/components/common/TurnkeyLogo";
import {
  MapPin,
  ChevronDown,
  Bell,
  WifiOff,
  RefreshCw,
  Trash2,
  AlertCircle,
  Clock,
  ArrowLeftRight,
} from "lucide-react";

interface MobileHeaderProps {
  activeProjectName?: string;
  projectCount?: number;
  onOpenProjectSheet: () => void;
}

export function MobileHeader({
  activeProjectName = "No project assigned",
  projectCount = 0,
  onOpenProjectSheet,
}: MobileHeaderProps) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();
  const { data: notifications } = useListNotifications();
  const isPreviewTenant = Boolean((user as any)?.previewTenant);

  const handleExitPreview = async () => {
    try {
      const res = await fetch("/api/super-admin/exit-tenant", { method: "POST", credentials: "include" });
      const data = await parseJsonResponseSafely<any>(res);
      if (data?.token) {
        localStorage.setItem("kanak_auth_token", data.token);
        localStorage.setItem("kanak_current_tenant_id", "1");
        window.dispatchEvent(new Event("kanak_auth_changed"));
      }
      await queryClient.invalidateQueries();
      setLocation("/");
    } catch {
      // ignore
    }
  };

  const role = user?.activeRole || "viewer";
  const roleMeta = ROLE_CONFIG[role] || {
    label: "Team Member",
    shortLabel: "Staff",
  };

  const unreadCount = (notifications || []).filter((n) => !n.isRead).length;
  const {
    isOnline,
    pendingDraftsCount,
    queuedItems,
    syncNow,
    discardItem,
    clearAllPending,
    isSyncing,
  } = useOfflineSync();
  const { productTitle } = useTenantConfig();
  const [syncSheetOpen, setSyncSheetOpen] = useState(false);

  useEffect(() => {
    if (syncSheetOpen && pendingDraftsCount === 0) {
      setSyncSheetOpen(false);
    }
  }, [syncSheetOpen, pendingDraftsCount]);

  return (
    <header className="sticky top-0 z-30 safe-area-pt bg-slate-950 shadow-sm">
      {/* Top Bar: Brand, Sync, Single Notification Bell */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-800 text-white px-3.5 py-2 flex items-center justify-between gap-2 border-b border-amber-500/20">
        <Link href="/" className="flex items-center gap-2 min-w-0 shrink-0">
          <TurnkeyMark className="w-8 h-8 rounded-lg shadow-xs ring-1 ring-amber-400/35 shrink-0" />
          <div className="leading-tight">
            <span className="font-extrabold text-sm tracking-tight block truncate max-w-[165px]">
              {productTitle}
            </span>
            <span className="text-[10px] text-amber-300/90 font-semibold block truncate max-w-[140px]">
              {roleMeta.label}
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          {isPreviewTenant && (
            <button
              type="button"
              onClick={() => void handleExitPreview()}
              className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold active:scale-95"
            >
              <ArrowLeftRight className="w-3 h-3" />
              <span>Exit Preview</span>
            </button>
          )}
          {pendingDraftsCount > 0 && (
            <button
              type="button"
              onClick={() => setSyncSheetOpen(true)}
              title="View or Sync Pending Field Drafts"
              className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/35 text-[11px] font-bold active:scale-95"
            >
              {isOnline ? (
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span>{pendingDraftsCount} Pending</span>
            </button>
          )}

          <Link href="/notifications">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              className="w-9 h-9 rounded-full relative text-slate-200 hover:text-white hover:bg-white/10"
            >
              <Bell className="w-4.5 h-4.5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Button>
          </Link>
        </div>
      </div>

      {/* Active Site Selector Bar */}
      <div className="bg-background/95 backdrop-blur-md border-b border-border px-3.5 py-1.5">
        <button
          type="button"
          onClick={onOpenProjectSheet}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left min-w-0 transition-colors active:scale-[0.99] ${
            projectCount === 0
              ? "bg-amber-50/70 dark:bg-amber-950/30 border-amber-300/70"
              : "bg-muted/60 hover:bg-muted border-border/80"
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <MapPin className={`w-4 h-4 shrink-0 ${projectCount === 0 ? "text-amber-600" : "text-primary"}`} />
            <span className="text-xs font-semibold truncate text-foreground">
              {projectCount === 0 ? "No project assigned" : activeProjectName}
            </span>
          </span>
          {projectCount === 0 ? (
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
              View Info
            </span>
          ) : projectCount === 1 ? (
            <span className="text-[11px] font-medium text-muted-foreground shrink-0">
              Assigned Site
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-primary shrink-0 flex items-center gap-0.5">
              Switch Site
              <ChevronDown className="w-3.5 h-3.5" />
            </span>
          )}
        </button>
      </div>

      <Sheet open={syncSheetOpen} onOpenChange={setSyncSheetOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[80dvh] p-4 flex flex-col safe-area-pb">
          <SheetHeader className="text-left pb-3 border-b border-border shrink-0">
            <SheetTitle className="text-base font-bold flex items-center gap-2">
              <RefreshCw className={`w-4 h-4 text-amber-600 ${isSyncing ? "animate-spin" : ""}`} />
              <span>Pending Field Sync ({pendingDraftsCount})</span>
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {isOnline
                ? "Connected — tap Sync Now to upload queued items or discard outdated drafts."
                : "Offline mode — queued items will upload automatically when connection restores."}
            </SheetDescription>
          </SheetHeader>

          <div className="py-3 flex-1 overflow-y-auto min-h-0 space-y-2">
            {queuedItems.map((item) => (
              <div
                key={item.id ?? item.idempotencyKey}
                className="p-3 rounded-xl border border-border/80 bg-muted/30 flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-semibold text-foreground truncate">{item.label}</p>
                    <Badge
                      variant={item.status === "failed" ? "destructive" : "outline"}
                      className="text-[10px] px-1.5 py-0 capitalize"
                    >
                      {item.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span>{new Date(item.timestamp).toLocaleString()}</span>
                  </p>
                  {item.lastError && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-start gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{item.lastError}</span>
                    </p>
                  )}
                </div>
                {item.id != null && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Discard ${item.label}`}
                    onClick={() => void discardItem(item.id!)}
                    className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-border flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              disabled={isSyncing || pendingDraftsCount === 0}
              onClick={() => void clearAllPending()}
              className="text-xs text-destructive border-destructive/30 hover:bg-destructive/10 gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Discard All
            </Button>
            <Button
              type="button"
              disabled={!isOnline || isSyncing || pendingDraftsCount === 0}
              onClick={() => void syncNow()}
              className="flex-1 text-xs font-bold gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              {isSyncing ? "Syncing..." : "Sync Now"}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}

