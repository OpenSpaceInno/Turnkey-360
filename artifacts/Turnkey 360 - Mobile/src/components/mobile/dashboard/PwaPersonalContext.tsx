import { useMemo } from "react";
import { format } from "date-fns";
import { useLocation } from "wouter";
import { Badge } from "@/components/ui/badge";
import { ROLE_CONFIG } from "@/lib/role-navigation";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { triggerMobileAction, type MobileQuickActionType } from "@/lib/mobile-actions";
import { cn } from "@/lib/utils";
import {
  Camera,
  FileText,
  AlertCircle,
  ShoppingCart,
  FileCheck,
  Briefcase,
  Users,
  CheckSquare,
  ShieldCheck,
  Warehouse,
  Package,
  Truck,
  Calculator,
  Receipt,
  TrendingUp,
  Ruler,
  Eye,
  Bell,
  Calendar,
  Shield,
  type LucideIcon,
} from "lucide-react";

export type PersonaDialogAction = "dpr" | "note" | "punch" | "mr";

interface QuickActionDef {
  id: string;
  label: string;
  icon: LucideIcon;
  tone: string;
  href?: string;
  dialog?: PersonaDialogAction;
  mobileAction?: MobileQuickActionType;
}

const ROLE_SUBTITLES: Record<string, string> = {
  super_admin: "SaaS tenant lifecycle, domain modules & governance",
  admin: "Company overview, approvals & live site health",
  project_manager: "Approve daily reports, check team attendance & sites",
  engineer: "Record daily work progress, site notes & issues",
  supervisor: "Log worker headcount, site notes & urgent issues",
  qa_engineer: "Review quality checks, snags & drawings",
  storekeeper: "Receive deliveries, issue materials & check stock",
  accountant: "Manage client bills, vendor payments & expenses",
  procurement_officer: "Approve material requests & track orders",
  sales_manager: "Follow up leads, site visits & client quotes",
  subcontractor: "View assigned work, measurement claims & drawings",
  viewer: "Track live site progress, photos & updates",
};

const ROLE_QUICK_ACTIONS: Record<string, QuickActionDef[]> = {
  super_admin: [
    { id: "saas", label: "SaaS Control", icon: Shield, tone: "text-amber-600 bg-amber-500/10", href: "/super-admin" },
    { id: "sites", label: "All Sites", icon: Briefcase, tone: "text-blue-600 bg-blue-500/10", href: "/projects" },
    { id: "approvals", label: "Pending Approvals", icon: FileCheck, tone: "text-purple-600 bg-purple-500/10", href: "/tasks" },
    { id: "note", label: "Write Site Note", icon: FileText, tone: "text-emerald-600 bg-emerald-500/10", dialog: "note" },
  ],
  admin: [
    { id: "approvals", label: "Pending Approvals", icon: FileCheck, tone: "text-purple-600 bg-purple-500/10", href: "/tasks" },
    { id: "sites", label: "All Sites", icon: Briefcase, tone: "text-blue-600 bg-blue-500/10", href: "/projects" },
    { id: "note", label: "Write Site Note", icon: FileText, tone: "text-emerald-600 bg-emerald-500/10", dialog: "note" },
    { id: "users", label: "Staff & Roles", icon: Users, tone: "text-amber-600 bg-amber-500/10", href: "/admin" },
  ],
  project_manager: [
    { id: "approvals", label: "Approve Reports", icon: FileCheck, tone: "text-blue-600 bg-blue-500/10", href: "/tasks" },
    { id: "projects", label: "My Projects", icon: Briefcase, tone: "text-indigo-600 bg-indigo-500/10", href: "/projects" },
    { id: "note", label: "Write Site Note", icon: FileText, tone: "text-emerald-600 bg-emerald-500/10", dialog: "note" },
    { id: "punch", label: "Report Issue", icon: AlertCircle, tone: "text-rose-600 bg-rose-500/10", dialog: "punch" },
  ],
  engineer: [
    { id: "dpr", label: "Submit Daily Report", icon: Camera, tone: "text-emerald-600 bg-emerald-500/10", dialog: "dpr" },
    { id: "note", label: "Write Site Note", icon: FileText, tone: "text-blue-600 bg-blue-500/10", dialog: "note" },
    { id: "punch", label: "Report Issue", icon: AlertCircle, tone: "text-rose-600 bg-rose-500/10", dialog: "punch" },
    { id: "mr", label: "Request Material", icon: ShoppingCart, tone: "text-amber-600 bg-amber-500/10", dialog: "mr" },
  ],
  supervisor: [
    { id: "muster", label: "Worker Headcount", icon: Users, tone: "text-amber-600 bg-amber-500/10", mobileAction: "supervisor_muster" },
    { id: "note", label: "Write Site Note", icon: FileText, tone: "text-blue-600 bg-blue-500/10", dialog: "note" },
    { id: "punch", label: "Report Issue", icon: AlertCircle, tone: "text-rose-600 bg-rose-500/10", dialog: "punch" },
    { id: "mr", label: "Request Material", icon: ShoppingCart, tone: "text-emerald-600 bg-emerald-500/10", dialog: "mr" },
  ],
  qa_engineer: [
    { id: "qa", label: "Quality Checks", icon: ShieldCheck, tone: "text-rose-600 bg-rose-500/10", href: "/tasks" },
    { id: "punch", label: "Report Snag", icon: AlertCircle, tone: "text-amber-600 bg-amber-500/10", dialog: "punch" },
    { id: "note", label: "Write QA Note", icon: FileText, tone: "text-blue-600 bg-blue-500/10", dialog: "note" },
    { id: "docs", label: "Drawings & Specs", icon: Eye, tone: "text-emerald-600 bg-emerald-500/10", href: "/documents" },
  ],
  storekeeper: [
    { id: "receive", label: "Receive Delivery", icon: Truck, tone: "text-teal-600 bg-teal-500/10", mobileAction: "store_receive" },
    { id: "issue", label: "Issue Material", icon: Package, tone: "text-amber-600 bg-amber-500/10", mobileAction: "store_issue" },
    { id: "stock", label: "Check Site Stock", icon: Warehouse, tone: "text-blue-600 bg-blue-500/10", href: "/procurement/stock" },
    { id: "mrs", label: "Material Requests", icon: ShoppingCart, tone: "text-emerald-600 bg-emerald-500/10", href: "/procurement" },
  ],
  accountant: [
    { id: "finance", label: "Money Overview", icon: TrendingUp, tone: "text-amber-600 bg-amber-500/10", href: "/finance" },
    { id: "ar", label: "Client Bills", icon: Receipt, tone: "text-emerald-600 bg-emerald-500/10", href: "/finance/ar" },
    { id: "ap", label: "Vendor Bills", icon: Calculator, tone: "text-blue-600 bg-blue-500/10", href: "/finance/ap" },
    { id: "docs", label: "Invoices & Files", icon: FileText, tone: "text-purple-600 bg-purple-500/10", href: "/documents" },
  ],
  procurement_officer: [
    { id: "mrs", label: "Material Requests", icon: ShoppingCart, tone: "text-teal-600 bg-teal-500/10", href: "/procurement" },
    { id: "pos", label: "Purchase Orders", icon: FileCheck, tone: "text-blue-600 bg-blue-500/10", href: "/procurement/orders" },
    { id: "stock", label: "Site Stock", icon: Warehouse, tone: "text-amber-600 bg-amber-500/10", href: "/procurement/stock" },
    { id: "note", label: "Write Note", icon: FileText, tone: "text-emerald-600 bg-emerald-500/10", dialog: "note" },
  ],
  sales_manager: [
    { id: "leads", label: "Client Leads", icon: Users, tone: "text-indigo-600 bg-indigo-500/10", href: "/leads" },
    { id: "projects", label: "Active Sites", icon: Briefcase, tone: "text-blue-600 bg-blue-500/10", href: "/projects" },
    { id: "meetings", label: "Client Meetings", icon: Calendar, tone: "text-emerald-600 bg-emerald-500/10", href: "/meetings" },
    { id: "note", label: "Write Note", icon: FileText, tone: "text-amber-600 bg-amber-500/10", dialog: "note" },
  ],
  subcontractor: [
    { id: "claim", label: "Submit Work Claim", icon: Ruler, tone: "text-orange-600 bg-orange-500/10", mobileAction: "subcontractor_mb" },
    { id: "tasks", label: "Assigned Work", icon: CheckSquare, tone: "text-blue-600 bg-blue-500/10", href: "/tasks" },
    { id: "note", label: "Write Site Note", icon: FileText, tone: "text-emerald-600 bg-emerald-500/10", dialog: "note" },
    { id: "docs", label: "Site Drawings", icon: Eye, tone: "text-purple-600 bg-purple-500/10", href: "/documents" },
  ],
  viewer: [
    { id: "progress", label: "Live Progress", icon: Briefcase, tone: "text-blue-600 bg-blue-500/10", href: "/projects" },
    { id: "updates", label: "Site Updates", icon: FileText, tone: "text-emerald-600 bg-emerald-500/10", href: "/communications" },
    { id: "docs", label: "Drawings & Photos", icon: Eye, tone: "text-purple-600 bg-purple-500/10", href: "/documents" },
    { id: "alerts", label: "Notifications", icon: Bell, tone: "text-amber-600 bg-amber-500/10", href: "/notifications" },
  ],
};

interface PwaPersonalContextProps {
  user: any;
  activePwaRole?: string;
  onQuickDialog?: (action: PersonaDialogAction) => void;
}

export function PwaPersonalContext({
  user,
  activePwaRole,
  onQuickDialog,
}: PwaPersonalContextProps) {
  const [location, setLocation] = useLocation();
  const { isModuleEnabled, terminology } = useTenantConfig();
  const role = activePwaRole || (user?.activeRole as string) || "engineer";
  const roleMeta = ROLE_CONFIG[role] || ROLE_CONFIG.viewer;
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";
  const materialLabel = terminology.materialLabel || "Material";

  const currentHour = new Date().getHours();
  const timeGreeting =
    currentHour < 12
      ? "Good morning"
      : currentHour < 17
      ? "Good afternoon"
      : "Good evening";

  const firstName = user?.name ? user.name.split(" ")[0] : "Team";
  const subtitle = (ROLE_SUBTITLES[role] || "Your daily work summary and quick shortcuts")
    .replace(/\bsite\b/gi, siteLabel.toLowerCase());
  const quickActions = useMemo(() => {
    const raw = ROLE_QUICK_ACTIONS[role] || ROLE_QUICK_ACTIONS.viewer;
    return raw
      .filter((item) => {
        if (item.dialog === "dpr") return isModuleEnabled("dpr");
        if (item.dialog === "note") return isModuleEnabled("communications");
        if (item.dialog === "punch") return isModuleEnabled("quality");
        if (item.dialog === "mr") return isModuleEnabled("procurement");
        if (item.href?.startsWith("/leads")) return isModuleEnabled("leads");
        if (item.href?.startsWith("/procurement")) return isModuleEnabled("procurement");
        if (item.href?.startsWith("/finance")) return isModuleEnabled("finance");
        if (item.href?.startsWith("/documents")) return isModuleEnabled("documents");
        if (item.href?.startsWith("/communications")) return isModuleEnabled("communications");
        if (item.href?.startsWith("/meetings")) return isModuleEnabled("meetings");
        if (item.href?.startsWith("/tasks")) return isModuleEnabled("tasks");
        return true;
      })
      .map((item) => {
        let label = item.label;
        if (item.id === "sites" || item.id === "projects") label = `${projectLabel}s`;
        else if (item.id === "note") label = `Write ${siteLabel} Note`;
        else if (item.id === "mr" || item.id === "mrs") label = `${materialLabel} Requests`;
        else if (item.id === "stock") label = `Check ${siteLabel} Stock`;
        else if (item.id === "updates") label = `${siteLabel} Updates`;
        return { ...item, label };
      });
  }, [role, isModuleEnabled, siteLabel, projectLabel, materialLabel]);

  const handleActionClick = (item: QuickActionDef) => {
    if (item.dialog && onQuickDialog) {
      onQuickDialog(item.dialog);
      return;
    }
    if (item.mobileAction) {
      triggerMobileAction(item.mobileAction, location, setLocation);
      return;
    }
    if (item.href) {
      setLocation(item.href);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-extrabold tracking-tight text-foreground truncate">
              {timeGreeting}, {firstName}
            </h2>
            <Badge
              variant="outline"
              className={cn("text-[10px] font-bold px-2 py-0.5 shrink-0", roleMeta.badgeClass)}
            >
              {roleMeta.shortLabel}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {format(new Date(), "EEEE, dd MMM")} · {subtitle}
          </p>
        </div>
      </div>

      {/* Role-Tailored Quick Actions */}
      <div className="grid grid-cols-2 gap-2">
        {quickActions.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleActionClick(item)}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-border/80 bg-card hover:border-primary/40 active:scale-[0.98] transition-all text-left shadow-2xs min-w-0"
            >
              <span className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", item.tone)}>
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-foreground leading-tight truncate">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
