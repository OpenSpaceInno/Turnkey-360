import { useState } from "react";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { PwaPersonalContext, type PersonaDialogAction } from "./PwaPersonalContext";
import { ROLE_CONFIG, getEffectivePermissions, getMobileMenuForRole } from "@/lib/role-navigation";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { useMobileProject } from "@/components/layout/mobile/MobileProjectContext";
import { MobileAttendanceWidget } from "@/components/mobile/MobileAttendanceWidget";
import { StepDprWizardModal } from "@/components/field/StepDprWizardModal";
import { QuickRichNoteDialog } from "@/components/field/QuickRichNoteDialog";
import { QuickPunchDialog } from "@/components/field/QuickPunchDialog";
import { QuickMaterialRequestDialog } from "@/components/field/QuickMaterialRequestDialog";
import { SiteEngineerPwaView } from "./roles/SiteEngineerPwaView";
import { QAEngineerPwaView } from "./roles/QAEngineerPwaView";
import { ProjectManagerPwaView } from "./roles/ProjectManagerPwaView";
import { SiteSupervisorPwaView } from "./roles/SiteSupervisorPwaView";
import { StorekeeperPwaView } from "./roles/StorekeeperPwaView";
import { SubcontractorPwaView } from "./roles/SubcontractorPwaView";
import { AdminPwaView } from "./roles/AdminPwaView";
import { ClientViewerPwaView } from "./roles/ClientViewerPwaView";
import { AccountantPwaView } from "./roles/AccountantPwaView";
import { ProcurementPwaView } from "./roles/ProcurementPwaView";
import { SalesManagerPwaView } from "./roles/SalesManagerPwaView";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowRight } from "lucide-react";

export function PwaDashboardContainer() {
  const { toast } = useToast();
  const { data: user, isLoading: loadingUser } = useGetCurrentUser();
  const { activeProject, isLoadingProjects, openProjectSheet } = useMobileProject();

  const activeRole = (user?.activeRole as string) || "engineer";
  const isPlatformConsoleMode = Boolean((user as any)?.isSuperAdmin && !(user as any)?.previewTenant);
  const { isModuleEnabled } = useTenantConfig();
  const { enabledModules, terminology } = useTenantConfig();
  const [quickDialog, setQuickDialog] = useState<PersonaDialogAction | null>(null);

  const handleQuickDialog = (action: PersonaDialogAction) => {
    if ((action === "dpr" || action === "punch" || action === "mr") && !activeProject?.id) {
      toast({
        title: "No Project Assigned Yet",
        description: "Ask your Project Manager or Administrator to assign you to a site first.",
        variant: "destructive",
      });
      return;
    }
    setQuickDialog(action);
  };

  if (loadingUser || isLoadingProjects) {
    return (
      <div className="space-y-4 pt-2">
        <div className="h-10 bg-muted/60 animate-pulse rounded-xl" />
        <div className="h-28 bg-muted/60 animate-pulse rounded-2xl" />
        <div className="grid grid-cols-2 gap-2">
          <div className="h-24 bg-muted/60 animate-pulse rounded-xl" />
          <div className="h-24 bg-muted/60 animate-pulse rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-6">
      <PwaPersonalContext
        user={user}
        activePwaRole={activeRole}
        onQuickDialog={handleQuickDialog}
      />

      {isModuleEnabled("workforce") && activeRole !== "viewer" && activeRole !== "admin" && activeRole !== "super_admin" && (
        <MobileAttendanceWidget
          projectId={activeProject?.id}
          projectName={activeProject?.name || "No project assigned"}
        />
      )}

      {activeRole === "engineer" && (
        <SiteEngineerPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "qa_engineer" && (
        <QAEngineerPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "project_manager" && (
        <ProjectManagerPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "supervisor" && (
        <SiteSupervisorPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "storekeeper" && (
        <StorekeeperPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "subcontractor" && (
        <SubcontractorPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {(activeRole === "admin" || (activeRole === "super_admin" && !isPlatformConsoleMode)) && (
        <AdminPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {isPlatformConsoleMode && (
        <Card className="border-amber-500/30 bg-amber-500/5 shadow-xs">
          <CardContent className="p-5 space-y-3">
            <h2 className="text-base font-bold">Product SaaS Control Plane</h2>
            <p className="text-xs text-muted-foreground">
              Manage SaaS organizations, domains, module subscriptions, ERP connectors, and role permissions.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href="/super-admin?tab=modules">
                <Button size="sm" className="gap-1">Tenants &amp; Modules <ArrowRight className="w-3.5 h-3.5" /></Button>
              </Link>
              <Link href="/super-admin?tab=domains">
                <Button size="sm" variant="outline">Domains</Button>
              </Link>
              <Link href="/super-admin?tab=erp">
                <Button size="sm" variant="outline">ERP Sync</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {activeRole === "viewer" && (
        <ClientViewerPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "accountant" && (
        <AccountantPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "procurement_officer" && (
        <ProcurementPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {activeRole === "sales_manager" && (
        <SalesManagerPwaView
          user={user}
          activeProject={activeProject}
          onOpenProjectSheet={openProjectSheet}
        />
      )}

      {!isPlatformConsoleMode && !ROLE_CONFIG[activeRole] && (
        <Card className="border-border/60 shadow-xs">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Welcome, {user?.name || "Team Member"}</h2>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-primary/10 text-primary">
                {activeRole.replace(/_/g, " ")}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Accessible modules for your role ({terminology?.projectLabel || "Workspace"}):
            </p>
            <div className="flex flex-wrap gap-2">
              {getMobileMenuForRole(activeRole, getEffectivePermissions(user), enabledModules)
                .filter((m) => m.href !== "/" && m.href !== "/notifications" && m.href !== "/settings")
                .slice(0, 6)
                .map((m) => (
                  <Link key={m.href} href={m.href}>
                    <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                      {m.label} <ArrowRight className="w-3 h-3" />
                    </Button>
                  </Link>
                ))}
            </div>
          </CardContent>
        </Card>
      )}
      <StepDprWizardModal
        open={quickDialog === "dpr"}
        onOpenChange={(open) => !open && setQuickDialog(null)}
        defaultProjectId={activeProject?.id}
      />
      <QuickRichNoteDialog
        open={quickDialog === "note"}
        onOpenChange={(open) => !open && setQuickDialog(null)}
        defaultProjectId={activeProject?.id}
      />
      <QuickPunchDialog
        open={quickDialog === "punch"}
        onOpenChange={(open) => !open && setQuickDialog(null)}
        defaultProjectId={activeProject?.id}
      />
      <QuickMaterialRequestDialog
        open={quickDialog === "mr"}
        onOpenChange={(open) => !open && setQuickDialog(null)}
        defaultProjectId={activeProject?.id}
      />
    </div>
  );
}
