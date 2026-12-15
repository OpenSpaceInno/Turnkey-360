import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MobileHeader } from "./MobileHeader";
import { MobileBottomDock } from "./MobileBottomDock";
import { MobileRoleDrawer } from "./MobileRoleDrawer";
import { MobileProjectSheet } from "./MobileProjectSheet";
import { MobileProjectProvider, useMobileProject } from "./MobileProjectContext";
import { FieldQuickActionSheet } from "@/components/field/FieldQuickActionSheet";
import { OfflineBanner } from "@/components/common/OfflineBanner";
import { PwaInstallPrompt } from "@/components/common/PwaInstallPrompt";
import { drainOfflineQueue } from "@/lib/offlineQueue";

interface MobileAppLayoutProps {
  children: ReactNode;
}

function MobileAppShell({
  children,
  projectSheetOpen,
  setProjectSheetOpen,
}: {
  children: ReactNode;
  projectSheetOpen: boolean;
  setProjectSheetOpen: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { activeProjectId, activeProjectName, projectCount, selectProject } = useMobileProject();
  const [actionSheetOpen, setActionSheetOpen] = useState(false);
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);

  useEffect(() => {
    (window as any).__kanakHandleHardwareBack = () => {
      if (actionSheetOpen) {
        setActionSheetOpen(false);
        return "closed";
      }
      if (projectSheetOpen) {
        setProjectSheetOpen(false);
        return "closed";
      }
      if (menuDrawerOpen) {
        setMenuDrawerOpen(false);
        return "closed";
      }
      const openDialog = document.querySelector('[role="dialog"]');
      if (openDialog) {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        return "closed";
      }
      const path = window.location.pathname;
      if (path !== "/" && path !== "/login" && path !== "/index.html" && window.history.length > 1) {
        window.history.back();
        return "navigated";
      }
      return "root";
    };
    return () => {
      delete (window as any).__kanakHandleHardwareBack;
    };
  }, [actionSheetOpen, projectSheetOpen, menuDrawerOpen, setProjectSheetOpen]);

  useEffect(() => {
    const syncWhenOnline = () => {
      if (document.visibilityState === "visible") {
        if (typeof navigator === "undefined" || navigator.onLine) {
          drainOfflineQueue().catch(() => {});
          queryClient.invalidateQueries({ queryKey: ["attendance_today"] });
          queryClient.invalidateQueries({ queryKey: ["attendance_team"] });
          queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
        }
      }
    };
    if (typeof navigator === "undefined" || navigator.onLine) {
      drainOfflineQueue().catch(() => {});
    }
    document.addEventListener("visibilitychange", syncWhenOnline);
    return () => document.removeEventListener("visibilitychange", syncWhenOnline);
  }, [queryClient]);

  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground antialiased selection:bg-primary/20">
      <OfflineBanner />

      <MobileHeader
        activeProjectName={activeProjectName}
        projectCount={projectCount}
        onOpenProjectSheet={() => setProjectSheetOpen(true)}
      />

      <main className="flex-1 w-full max-w-lg mx-auto px-3.5 pt-2 pb-24 overflow-x-hidden">
        {children}
      </main>

      <MobileBottomDock
        onOpenActionSheet={() => setActionSheetOpen(true)}
        onOpenMenuDrawer={() => setMenuDrawerOpen(true)}
      />

      <FieldQuickActionSheet
        open={actionSheetOpen}
        onOpenChange={setActionSheetOpen}
        defaultProjectId={activeProjectId}
        onRequestProjectSelect={() => setProjectSheetOpen(true)}
      />

      <MobileProjectSheet
        open={projectSheetOpen}
        onOpenChange={setProjectSheetOpen}
        activeProjectId={activeProjectId}
        onSelectProject={selectProject}
      />

      <MobileRoleDrawer
        open={menuDrawerOpen}
        onOpenChange={setMenuDrawerOpen}
      />

      <PwaInstallPrompt />
    </div>
  );
}

export function MobileAppLayout({ children }: MobileAppLayoutProps) {
  const [projectSheetOpen, setProjectSheetOpen] = useState(false);

  return (
    <MobileProjectProvider onOpenSheet={() => setProjectSheetOpen(true)}>
      <MobileAppShell
        projectSheetOpen={projectSheetOpen}
        setProjectSheetOpen={setProjectSheetOpen}
      >
        {children}
      </MobileAppShell>
    </MobileProjectProvider>
  );
}

