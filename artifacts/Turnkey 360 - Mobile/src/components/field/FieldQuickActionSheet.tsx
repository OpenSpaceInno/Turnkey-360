import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { useGetCurrentUser, useListProjects, getListProjectsQueryKey } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { hasUserPermission } from "@/lib/role-navigation";
import { triggerMobileAction } from "@/lib/mobile-actions";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  HardHat,
  Clock,
  AlertCircle,
  Banknote,
  ShoppingCart,
  Camera,
  CalendarCheck,
  ChevronRight,
  Sparkles,
  Compass,
  Users,
  Warehouse,
  Ruler,
  CheckCircle2,
  Truck,
  Package,
  Receipt,
  Scale,
  ShieldCheck,
  Award,
  FileText,
  Factory,
} from "lucide-react";

import { StepDprWizardModal } from "./StepDprWizardModal";
import { QuickPunchDialog } from "./QuickPunchDialog";
import { QuickExpenseDialog } from "./QuickExpenseDialog";
import { QuickMaterialRequestDialog } from "./QuickMaterialRequestDialog";
import { QuickAttendanceDialog } from "./QuickAttendanceDialog";
import { PocketDrawingsModal } from "./PocketDrawingsModal";
import { QuickRichNoteDialog } from "./QuickRichNoteDialog";

interface FieldQuickActionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: number;
  onRequestProjectSelect?: () => void;
}

export function FieldQuickActionSheet({
  open,
  onOpenChange,
  defaultProjectId,
  onRequestProjectSelect,
}: FieldQuickActionSheetProps) {
  const [location, setLocation] = useLocation();
  const { data: user } = useGetCurrentUser();
  const { toast } = useToast();
  const { isModuleEnabled, terminology, fieldOps } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const dprLabel = terminology.dprLabel || "Daily Progress Report";
  const defectLabel = terminology.defectLabel || "Issue";
  const materialLabel = terminology.materialLabel || "Materials";
  const workshopLabel = terminology.workshopLabel || "Workshop";
  const role = (user?.activeRole as string) || "engineer";

  const [dprOpen, setDprOpen] = useState(false);
  const [punchOpen, setPunchOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [mrOpen, setMrOpen] = useState(false);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [drawingsOpen, setDrawingsOpen] = useState(false);
  const { data: projects = [] } = useListProjects({
    query: { queryKey: getListProjectsQueryKey(), enabled: drawingsOpen && Boolean(defaultProjectId) },
  });
  const [richNoteOpen, setRichNoteOpen] = useState(false);

  const openDrawingsSafely = () => {
    onOpenChange(false);
    if (!defaultProjectId) {
      toast({
        title: "Select a Site First",
        description: "Pick a site before viewing project drawings.",
      });
      onRequestProjectSelect?.();
      return;
    }
    setDrawingsOpen(true);
  };

  const actions = useMemo(() => {
    const projectUrl = (tab?: string) =>
      defaultProjectId ? `/projects/${defaultProjectId}${tab ? `?tab=${tab}` : ""}` : "/projects";

    // 1. Role: Site Supervisor / Foreman
    if (role === "supervisor") {
      return [
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Start or end your workday on site",
          icon: Clock,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
        {
          id: "muster",
          title: "Worker Headcount & Work",
          desc: "Log today's crew count and finished work",
          icon: Users,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            triggerMobileAction("supervisor_muster", location, setLocation);
          },
        },
        {
          id: "punch",
          title: `Log ${siteLabel} ${defectLabel}`,
          desc: fieldOps.quickActionCopy.defectDesc,
          icon: AlertCircle,
          color: "bg-rose-500/10 text-rose-600 border-rose-500/20",
          action: () => {
            onOpenChange(false);
            setPunchOpen(true);
          },
        },
        {
          id: "indent",
          title: `Request ${materialLabel}`,
          desc: fieldOps.quickActionCopy.indentDesc,
          icon: ShoppingCart,
          color: "bg-blue-500/10 text-blue-600 border-blue-500/20",
          action: () => {
            onOpenChange(false);
            setMrOpen(true);
          },
        },
        {
          id: "rich_note",
          title: `${siteLabel} Note & Photo`,
          desc: fieldOps.quickActionCopy.noteDesc,
          icon: FileText,
          color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          action: () => {
            onOpenChange(false);
            setRichNoteOpen(true);
          },
        },
        {
          id: "drawings",
          title: `View ${siteLabel} Drawings`,
          desc: fieldOps.quickActionCopy.drawingsDesc,
          icon: Compass,
          color: "bg-sky-500/10 text-sky-600 border-sky-500/20",
          action: openDrawingsSafely,
        },
        {
          id: "expense",
          title: `Request ${siteLabel} Expense`,
          desc: fieldOps.quickActionCopy.expenseDesc,
          icon: Banknote,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setExpenseOpen(true);
          },
        },
      ];
    }

    // 2. Role: Storekeeper / Material Controller
    if (role === "storekeeper") {
      return [
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Start or end your store shift",
          icon: Clock,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
        {
          id: "receive_grn",
          title: "Receive Materials (GRN)",
          desc: "Log incoming delivery and challan photo",
          icon: Truck,
          color: "bg-blue-500/10 text-blue-600 border-blue-500/20",
          action: () => {
            onOpenChange(false);
            triggerMobileAction("store_receive", location, setLocation);
          },
        },
        {
          id: "issue_store",
          title: "Issue Stock to Site",
          desc: "Dispatch materials from store to work team",
          icon: Package,
          color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          action: () => {
            onOpenChange(false);
            triggerMobileAction("store_issue", location, setLocation);
          },
        },
        {
          id: "stock_matrix",
          title: "Check Stock Levels",
          desc: "View quantities on hand and low-stock items",
          icon: Warehouse,
          color: "bg-teal-500/10 text-teal-600 border-teal-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/procurement/stock");
          },
        },
        {
          id: "reorder",
          title: "Request Replenishment",
          desc: "Raise a material purchase indent",
          icon: ShoppingCart,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setMrOpen(true);
          },
        },
        {
          id: "expense",
          title: `Request ${siteLabel} Expense`,
          desc: "Log unloading labour, freight, or urgent store expenses",
          icon: Banknote,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setExpenseOpen(true);
          },
        },
      ];
    }

    // 3. Role: Subcontractor / Trade Partner
    if (role === "subcontractor") {
      return [
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Record your arrival and exit on site",
          icon: Clock,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
        {
          id: "claim_measurement",
          title: "Submit Work Measurement",
          desc: "Log completed work quantities and photos",
          icon: Ruler,
          color: "bg-purple-500/10 text-purple-600 border-purple-500/20",
          action: () => {
            onOpenChange(false);
            triggerMobileAction("subcontractor_mb", location, setLocation);
          },
        },
        {
          id: "rich_note",
          title: "Site Note & Photo",
          desc: "Send progress notes or blockers to the PM",
          icon: FileText,
          color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          action: () => {
            onOpenChange(false);
            setRichNoteOpen(true);
          },
        },
        {
          id: "drawings",
          title: "View Drawings",
          desc: "Open approved layouts for your work",
          icon: Compass,
          color: "bg-sky-500/10 text-sky-600 border-sky-500/20",
          action: openDrawingsSafely,
        },
      ];
    }

    // 4. Role: Accountant / Finance Controller
    if (role === "accountant") {
      return [
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Record your daily shift IN and OUT times",
          icon: Clock,
          color: "bg-slate-500/10 text-slate-600 border-slate-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
        {
          id: "client_ar",
          title: "Client Bills (AR)",
          desc: "Check client invoices and incoming payments",
          icon: Receipt,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/finance/ar");
          },
        },
        {
          id: "vendor_ap",
          title: "Vendor Bills (AP)",
          desc: "Review vendor bills and payout schedules",
          icon: Package,
          color: "bg-blue-500/10 text-blue-600 border-blue-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/finance/ap");
          },
        },
        {
          id: "petty_cash",
          title: "Site Expenses & Cash",
          desc: "Review expense vouchers and cash balances",
          icon: Banknote,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/finance");
          },
        },
      ];
    }

    // 5. Role: Procurement Officer
    if (role === "procurement_officer") {
      return [
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Record your daily work IN and OUT times",
          icon: Clock,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
        {
          id: "material_reqs",
          title: "Material Requests",
          desc: "Review site requests and send vendor quotes",
          icon: ShoppingCart,
          color: "bg-teal-500/10 text-teal-600 border-teal-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/procurement");
          },
        },
        {
          id: "purchase_orders",
          title: "Purchase Orders",
          desc: "Issue POs and track vendor deliveries",
          icon: Package,
          color: "bg-blue-500/10 text-blue-600 border-blue-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/procurement/orders");
          },
        },
        {
          id: "stock_alerts",
          title: "Stock Levels",
          desc: "Check low stock items across sites",
          icon: Warehouse,
          color: "bg-rose-500/10 text-rose-600 border-rose-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/procurement/stock");
          },
        },
        {
          id: "expense",
          title: `Request ${siteLabel} Expense`,
          desc: "Raise urgent vendor spot purchase or sample freight claim",
          icon: Banknote,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setExpenseOpen(true);
          },
        },
      ];
    }

    // 6. Role: Sales Manager / BD
    if (role === "sales_manager") {
      return [
        {
          id: "new_lead",
          title: "Open Sales Leads",
          desc: "Add or update customer inquiries and quotes",
          icon: Users,
          color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          action: () => {
            onOpenChange(false);
            setLocation("/leads");
          },
        },
        {
          id: "rich_note",
          title: "Site Visit Note",
          desc: "Write checklists, client notes, or voice memos",
          icon: FileText,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setRichNoteOpen(true);
          },
        },
        {
          id: "drawings",
          title: "View Drawings",
          desc: "Open floor plans and design layouts",
          icon: Compass,
          color: "bg-sky-500/10 text-sky-600 border-sky-500/20",
          action: openDrawingsSafely,
        },
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Record your daily shift IN and OUT times",
          icon: Clock,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
      ];
    }

    // 6b. Role: QA / QC Engineer
    if (role === "qa_engineer") {
      return [
        {
          id: "attendance",
          title: "Mark Attendance (IN / OUT)",
          desc: "Start or end your site inspection shift",
          icon: Clock,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setAttendanceOpen(true);
          },
        },
        {
          id: "qa_checklists",
          title: "Quality Checklists",
          desc: "Inspect site quality checks and sign-offs",
          icon: ShieldCheck,
          color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          action: () => {
            onOpenChange(false);
            setLocation(projectUrl("quality"));
          },
        },
        {
          id: "qa_ncr",
          title: "Report Issue / Defect",
          desc: "Snap a photo of any quality defect",
          icon: AlertCircle,
          color: "bg-rose-500/10 text-rose-600 border-rose-500/20",
          action: () => {
            onOpenChange(false);
            setPunchOpen(true);
          },
        },
        {
          id: "qa_drawings",
          title: "View Site Drawings",
          desc: "Check approved layouts before inspection",
          icon: Compass,
          color: "bg-sky-500/10 text-sky-600 border-sky-500/20",
          action: openDrawingsSafely,
        },
        {
          id: "expense",
          title: `Request ${siteLabel} Expense`,
          desc: "Raise lab testing, core-cutting, or sample courier charges",
          icon: Banknote,
          color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
          action: () => {
            onOpenChange(false);
            setExpenseOpen(true);
          },
        },
      ];
    }

    // 6c. Role: Client / PMC (Read-Only Portal)
    if (role === "viewer") {
      return [
        {
          id: "viewer_portal",
          title: "Project Updates & Approvals",
          desc: "View site photos and pending finish approvals",
          icon: Award,
          color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
          action: () => {
            onOpenChange(false);
            setLocation(projectUrl("client-portal"));
          },
        },
        {
          id: "viewer_drawings",
          title: "View Drawings",
          desc: "Open architectural and interior floor plans",
          icon: Compass,
          color: "bg-sky-500/10 text-sky-600 border-sky-500/20",
          action: openDrawingsSafely,
        },
        {
          id: "viewer_projects",
          title: "Project Progress",
          desc: "Check work schedule and milestone updates",
          icon: HardHat,
          color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
          action: () => {
            onOpenChange(false);
            setLocation(projectUrl());
          },
        },
      ];
    }

    // 7. Default / Site Engineer / Project Manager / Admin (Focused Plain-English Actions)
    return [
      {
        id: "attendance",
        title: "Mark Attendance (IN / OUT)",
        desc: "Start or end your workday on site with time tracking",
        icon: Clock,
        color: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
        action: () => {
          onOpenChange(false);
          setAttendanceOpen(true);
        },
      },
      {
        id: "dpr",
        title: dprLabel,
        desc: fieldOps.quickActionCopy.dprDesc,
        icon: HardHat,
        color: "bg-amber-500/10 text-amber-600 border-amber-500/20",
        action: () => {
          onOpenChange(false);
          setDprOpen(true);
        },
      },
      {
        id: "punch",
        title: `Log ${siteLabel} ${defectLabel}`,
        desc: fieldOps.quickActionCopy.defectDesc,
        icon: AlertCircle,
        color: "bg-rose-500/10 text-rose-600 border-rose-500/20",
        action: () => {
          onOpenChange(false);
          setPunchOpen(true);
        },
      },
      {
        id: "indent",
        title: `Request ${materialLabel}`,
        desc: fieldOps.quickActionCopy.indentDesc,
        icon: ShoppingCart,
        color: "bg-blue-500/10 text-blue-600 border-blue-500/20",
        action: () => {
          onOpenChange(false);
          setMrOpen(true);
        },
      },
      {
        id: "expense",
        title: `Record ${siteLabel} Expense`,
        desc: fieldOps.quickActionCopy.expenseDesc,
        icon: Banknote,
        color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20",
        action: () => {
          onOpenChange(false);
          setExpenseOpen(true);
        },
      },
      {
        id: "rich_note",
        title: `${siteLabel} Note & Photo`,
        desc: fieldOps.quickActionCopy.noteDesc,
        icon: FileText,
        color: "bg-violet-500/10 text-violet-600 border-violet-500/20",
        action: () => {
          onOpenChange(false);
          setRichNoteOpen(true);
        },
      },
      {
        id: "drawings",
        title: `View ${siteLabel} Drawings`,
        desc: fieldOps.quickActionCopy.drawingsDesc,
        icon: Compass,
        color: "bg-sky-500/10 text-sky-600 border-sky-500/20",
        action: openDrawingsSafely,
      },
      ...(role === "admin" || role === "project_manager"
        ? [
            {
              id: "quality",
              title: "Quality & Safety Checks",
              desc: "Open project quality checklists and open issues",
              icon: ShieldCheck,
              color: "bg-teal-500/10 text-teal-600 border-teal-500/20",
              action: () => {
                onOpenChange(false);
                setLocation(projectUrl("quality"));
              },
            },
          ]
        : []),
      {
        id: "workshop",
        title: `${workshopLabel} Queue`,
        desc: "View factory batches, cut-lists, and dispatch status",
        icon: Factory,
        color: "bg-orange-500/10 text-orange-600 border-orange-500/20",
        action: () => {
          onOpenChange(false);
          setLocation("/workshop");
        },
      },
    ];
  }, [role, onOpenChange, setLocation, defaultProjectId, siteLabel, dprLabel, defectLabel, materialLabel, workshopLabel, fieldOps]);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="bottom" className="rounded-t-3xl max-h-[85vh] p-4 sm:p-6 bg-background">
          <div className="w-12 h-1.5 bg-muted rounded-full mx-auto mb-4" />
          <SheetHeader className="text-left pb-3 border-b">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded-md bg-primary/10 text-primary">
                <Sparkles className="w-4 h-4" />
              </span>
              <SheetTitle className="text-lg font-bold">
                {role === "viewer" ? "Project Shortcuts" : "Quick Actions"}
              </SheetTitle>
            </div>
            <SheetDescription className="text-xs text-muted-foreground">
              {role === "viewer"
                ? "Open project updates, drawings, and approvals"
                : "Choose what you want to do today"}
            </SheetDescription>
          </SheetHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 py-4 overflow-y-auto max-h-[60vh]">
            {actions
              .filter((act) => {
                const modMap: Record<string, string> = {
                  attendance: "workforce",
                  muster: "workforce",
                  dpr: "dpr",
                  punch: "quality",
                  qa_ncr: "quality",
                  qa_checklists: "quality",
                  quality: "quality",
                  indent: "procurement",
                  mr: "procurement",
                  reorder: "procurement",
                  receive_grn: "procurement",
                  issue_store: "procurement",
                  expense: "finance",
                  claim_measurement: "finance",
                  drawings: "documents",
                  qa_drawings: "documents",
                  viewer_drawings: "documents",
                  rich_note: "communications",
                  workshop: "workshop_production",
                };
                const permMap: Record<string, string[]> = {
                  attendance: ["field:muster", "projects:view"],
                  muster: ["field:muster", "tasks:manage"],
                  dpr: ["dpr:create"],
                  punch: ["field:snags", "quality:inspect"],
                  qa_ncr: ["quality:inspect", "field:snags"],
                  qa_checklists: ["quality:inspect"],
                  quality: ["quality:inspect", "field:snags"],
                  indent: ["procurement:requests"],
                  mr: ["procurement:requests"],
                  reorder: ["procurement:requests", "stock:view"],
                  receive_grn: ["store:grn"],
                  issue_store: ["store:issue"],
                  expense: ["finance:petty_cash", "finance:ap_manage"],
                  claim_measurement: ["subcontractor:claims", "finance:ar_manage"],
                  drawings: ["drawings:manage", "projects:view"],
                  qa_drawings: ["drawings:manage", "projects:view"],
                  viewer_drawings: ["drawings:manage", "projects:view", "read:all"],
                  rich_note: ["communications:post", "projects:view"],
                  workshop: ["workshop:view", "workshop:manage"],
                };
                const mod = modMap[act.id];
                if (mod && !isModuleEnabled(mod)) return false;
                const reqPerms = permMap[act.id];
                if (reqPerms && !hasUserPermission(user, reqPerms)) return false;
                return true;
              })
              .map((act) => {
              const Icon = act.icon;
              const requiresSite = [
                "attendance",
                "dpr",
                "punch",
                "indent",
                "mr",
                "reorder",
                "muster",
                "receive_grn",
                "issue_store",
                "claim_measurement",
                "drawings",
              ].includes(act.id);
              return (
                <button
                  type="button"
                  key={act.id}
                  onClick={() => {
                    if (requiresSite && !defaultProjectId) {
                      onOpenChange(false);
                      toast({
                        title: "No Project Assigned Yet",
                        description: "Ask your Project Manager or Administrator to assign you to a site first.",
                      });
                      onRequestProjectSelect?.();
                      return;
                    }
                    act.action();
                  }}
                  className="flex items-center justify-between p-3.5 rounded-2xl border bg-card hover:bg-muted/40 transition-all text-left group shadow-2xs hover:shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${act.color}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-foreground group-hover:text-primary transition-colors truncate">
                        {act.title}
                      </h4>
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {act.desc}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground/60 group-hover:text-foreground shrink-0 transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>

      {/* Connected Modals — mounted only when opened to avoid eager background queries */}
      {dprOpen && (
        <StepDprWizardModal
          open={dprOpen}
          onOpenChange={setDprOpen}
          defaultProjectId={defaultProjectId}
        />
      )}
      {attendanceOpen && (
        <QuickAttendanceDialog
          open={attendanceOpen}
          onOpenChange={setAttendanceOpen}
          defaultProjectId={defaultProjectId}
        />
      )}
      {punchOpen && (
        <QuickPunchDialog
          open={punchOpen}
          onOpenChange={setPunchOpen}
          defaultProjectId={defaultProjectId}
        />
      )}
      {expenseOpen && (
        <QuickExpenseDialog
          open={expenseOpen}
          onOpenChange={setExpenseOpen}
          defaultProjectId={defaultProjectId}
        />
      )}
      {mrOpen && (
        <QuickMaterialRequestDialog
          open={mrOpen}
          onOpenChange={setMrOpen}
          defaultProjectId={defaultProjectId}
        />
      )}
      {drawingsOpen && defaultProjectId && (
        <PocketDrawingsModal
          open={drawingsOpen}
          onOpenChange={setDrawingsOpen}
          projectId={defaultProjectId}
          projectName={projects.find((p: any) => p.id === defaultProjectId)?.name}
        />
      )}
      {richNoteOpen && (
        <QuickRichNoteDialog
          open={richNoteOpen}
          onOpenChange={setRichNoteOpen}
          defaultProjectId={defaultProjectId}
        />
      )}
    </>
  );
}

