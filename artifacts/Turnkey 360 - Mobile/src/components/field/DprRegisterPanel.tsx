import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import {
  downloadAuthenticated,
  formatFriendlyErrorMessage,
  parseJsonResponseSafely,
} from "@/lib/authFetch";
import { cn } from "@/lib/utils";
import { PromptInputDialog } from "@/components/common/PromptInputDialog";
import {
  MobileApprovalDetailDialog,
  MobileApprovalItem,
} from "@/components/mobile/MobileApprovalDetailDialog";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  HardHat,
  Search,
  Users,
} from "lucide-react";

type DprRow = {
  id: number;
  projectId: number | null;
  projectName: string;
  projectLocation?: string;
  engineerName: string;
  subject: string;
  date: string;
  status: string;
  workExecuted?: string;
  hindrances?: string;
  totalLabour?: number;
  machinery?: any;
  photos?: any[];
  quantities?: any[];
  meta?: Record<string, any>;
  revisionNotes?: string | null;
  approvedBy?: string | null;
};

const STATUS_TABS = [
  { key: "all", label: "All DPRs" },
  { key: "submitted", label: "Submitted" },
  { key: "revision_requested", label: "Revision" },
  { key: "approved", label: "Approved" },
] as const;

export function DprRegisterPanel({
  projectId,
  compact = false,
}: {
  projectId?: number;
  compact?: boolean;
}) {
  const { data: user } = useGetCurrentUser();
  const { toast } = useToast();
  const { terminology } = useTenantConfig();
  const dprLabel = terminology.dprLabel || "Daily Progress Report";
  const siteLabel = terminology.siteLabel || "Site";
  const queryClient = useQueryClient();
  const role = user?.activeRole || "viewer";
  const canVerify = ["admin", "super_admin", "project_manager"].includes(role);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [actingId, setActingId] = useState<number | null>(null);
  const [revisionDpr, setRevisionDpr] = useState<DprRow | null>(null);
  const [selectedDetailDpr, setSelectedDetailDpr] = useState<DprRow | null>(null);

  const queryUrl = projectId ? `/api/dpr/list?projectId=${projectId}` : "/api/dpr/list";

  const {
    data: dprs = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<DprRow[]>({
    queryKey: ["dpr_list", projectId ?? "all"],
    queryFn: async () => {
      const res = await fetch(queryUrl, { credentials: "include" });
      const data = await parseJsonResponseSafely(res);
      return Array.isArray(data) ? data : [];
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dprs.filter((d) => {
      const st = String(d.status || "submitted").toLowerCase();
      if (statusFilter !== "all" && st !== statusFilter) return false;
      if (!q) return true;
      return (
        (d.subject || "").toLowerCase().includes(q) ||
        (d.projectName || "").toLowerCase().includes(q) ||
        (d.engineerName || "").toLowerCase().includes(q) ||
        (d.workExecuted || "").toLowerCase().includes(q)
      );
    });
  }, [dprs, statusFilter, search]);

  const executeDprAction = async (dpr: DprRow, action: "approve" | "revision", notes = "") => {
    setActingId(dpr.id);
    try {
      const res = await fetch(
        `/api/dpr/${dpr.id}/${action === "approve" ? "approve" : "request-revision"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: action === "revision" ? JSON.stringify({ notes }) : JSON.stringify({}),
        }
      );
      await parseJsonResponseSafely(res);
      await invalidateWorkflowQueries(queryClient, dpr.projectId);
      toast({
        title: action === "approve" ? "DPR Approved" : "Revision Requested",
        description:
          action === "approve"
            ? `${dpr.projectName} DPR approved and project progress updated.`
            : "Site team notified to revise this report.",
      });
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: formatFriendlyErrorMessage(err, "Unable to update report."),
        variant: "destructive",
      });
    } finally {
      setActingId(null);
    }
  };

  const handleAction = async (dpr: DprRow, action: "approve" | "revision") => {
    if (action === "revision") {
      setRevisionDpr(dpr);
      return;
    }
    await executeDprAction(dpr, "approve");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === "all"
                ? dprs.length
                : dprs.filter((d) => String(d.status || "submitted").toLowerCase() === tab.key).length;
            return (
              <Button
                key={tab.key}
                size="sm"
                variant={statusFilter === tab.key ? "default" : "outline"}
                onClick={() => setStatusFilter(tab.key)}
                className="h-8 text-xs rounded-full shrink-0"
              >
                {tab.label} ({count})
              </Button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-2.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search site, engineer, work..."
            className="pl-8 h-8 text-xs"
          />
        </div>
      </div>

      {isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 flex items-center justify-between gap-2 text-xs text-destructive">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formatFriendlyErrorMessage(error, "Unable to load DPR register.")}
            </span>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading site DPR register...</div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center text-xs text-muted-foreground space-y-1.5">
            <HardHat className="w-7 h-7 mx-auto opacity-35" />
            <p className="font-medium text-foreground">No {dprLabel} logs match this filter</p>
            <p>Submitted, revision-requested, and approved logs across your {siteLabel.toLowerCase()}s appear here.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((dpr) => {
            const status = String(dpr.status || "submitted").toLowerCase();
            const isPending = status === "submitted" || status === "revision_requested";
            const cleanSubject = (dpr.subject || "").replace(/\s*\[STATUS:[^\]]+\]/i, "").trim();

            return (
              <Card
                key={dpr.id}
                onClick={() => setSelectedDetailDpr(dpr)}
                className="border shadow-2xs cursor-pointer hover:border-primary/40 transition-colors"
              >
                <CardContent className={cn("space-y-2", compact ? "p-3.5" : "p-4")}>
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-foreground">
                          {cleanSubject || `DPR #${dpr.id}`}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] capitalize",
                            status === "approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                              : status === "revision_requested"
                                ? "bg-amber-50 text-amber-700 border-amber-300"
                                : "bg-blue-50 text-blue-700 border-blue-300"
                          )}
                        >
                          {status.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {dpr.projectName} · Logged by {dpr.engineerName} ·{" "}
                        {dpr.date ? new Date(dpr.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : ""}
                        {status === "approved" && dpr.approvedBy ? ` · Approved by ${dpr.approvedBy}` : ""}
                      </p>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1.5 shrink-0"
                    >
                      <Badge variant="secondary" className="text-[10px] gap-1">
                        <Users className="w-3 h-3" /> {dpr.totalLabour || 0} Workers
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px] gap-1"
                        onClick={() => setSelectedDetailDpr(dpr)}
                      >
                        <Eye className="w-3 h-3" /> View
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px] gap-1"
                        onClick={() => {
                          void downloadAuthenticated(`/api/reports/dpr/${dpr.id}/pdf`, { openInTab: true }).catch((e) => {
                            toast({
                              variant: "destructive",
                              title: "PDF Download Failed",
                              description: formatFriendlyErrorMessage(e, "Unable to export DPR PDF."),
                            });
                          });
                        }}
                      >
                        <Download className="w-3 h-3" /> PDF
                      </Button>
                    </div>
                  </div>

                  {dpr.workExecuted && (
                    <p className="text-xs text-muted-foreground line-clamp-2">{dpr.workExecuted}</p>
                  )}

                  {status === "revision_requested" && dpr.revisionNotes && (
                    <div className="p-2 rounded-lg border border-amber-300 bg-amber-50/70 text-[11px] text-amber-900">
                      <span className="font-bold">PM Revision Note: </span>
                      {dpr.revisionNotes}
                    </div>
                  )}

                  {canVerify && isPending && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center justify-end gap-2 pt-1"
                    >
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actingId === dpr.id}
                        className="h-7 text-xs text-amber-700 border-amber-300 hover:bg-amber-50"
                        onClick={() => void handleAction(dpr, "revision")}
                      >
                        Request Revision
                      </Button>
                      <Button
                        size="sm"
                        disabled={actingId === dpr.id}
                        className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                        onClick={() => void handleAction(dpr, "approve")}
                      >
                        <CheckCircle2 className="w-3 h-3 mr-1" /> Approve
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <MobileApprovalDetailDialog
        open={Boolean(selectedDetailDpr)}
        onOpenChange={(open) => {
          if (!open) setSelectedDetailDpr(null);
        }}
        canAct={canVerify}
        item={
          selectedDetailDpr
            ? ({
                id: selectedDetailDpr.id,
                type: "dpr",
                title: (selectedDetailDpr.subject || "").replace(/\s*\[STATUS:[^\]]+\]/i, "").trim() || `DPR #${selectedDetailDpr.id}`,
                referenceNumber: `DPR-${String(selectedDetailDpr.id).padStart(4, "0")}`,
                projectId: selectedDetailDpr.projectId,
                projectName: selectedDetailDpr.projectName,
                requesterOrVendor: `Logged by ${selectedDetailDpr.engineerName}`,
                amountOrQuantity: `${selectedDetailDpr.totalLabour || 0} Workers`,
                status: selectedDetailDpr.status || "submitted",
                details: selectedDetailDpr.workExecuted || selectedDetailDpr.meta?.workExecuted || undefined,
                photos: Array.isArray(selectedDetailDpr.photos || selectedDetailDpr.meta?.photos)
                  ? (selectedDetailDpr.photos || selectedDetailDpr.meta?.photos)
                  : undefined,
                createdAt: selectedDetailDpr.date,
                pdfUrl: `/api/reports/dpr/${selectedDetailDpr.id}/pdf`,
                revisionNotes: selectedDetailDpr.revisionNotes,
                rawMeta: {
                  ...(selectedDetailDpr.meta || {}),
                  workExecuted: selectedDetailDpr.workExecuted || selectedDetailDpr.meta?.workExecuted,
                  hindrances: selectedDetailDpr.hindrances || selectedDetailDpr.meta?.hindrances,
                  machinery: selectedDetailDpr.machinery ?? selectedDetailDpr.meta?.machinery,
                  quantities: selectedDetailDpr.quantities ?? selectedDetailDpr.meta?.quantities,
                  totalLabour: selectedDetailDpr.totalLabour ?? selectedDetailDpr.meta?.totalLabour,
                },
              } as MobileApprovalItem)
            : null
        }
        onActionComplete={() => {
          void refetch();
        }}
      />

      <PromptInputDialog
        open={Boolean(revisionDpr)}
        onOpenChange={(open) => {
          if (!open) setRevisionDpr(null);
        }}
        title="Request Report Revision"
        description={revisionDpr ? `${revisionDpr.projectName}` : undefined}
        label="Revision instructions"
        defaultValue="Please verify quantities and attach photos."
        confirmLabel="Send for Revision"
        busy={Boolean(revisionDpr && actingId === revisionDpr.id)}
        onConfirm={async (val) => {
          if (!revisionDpr) return;
          const target = revisionDpr;
          setRevisionDpr(null);
          await executeDprAction(target, "revision", val || "Please update and resubmit this report.");
        }}
      />
    </div>
  );
}
