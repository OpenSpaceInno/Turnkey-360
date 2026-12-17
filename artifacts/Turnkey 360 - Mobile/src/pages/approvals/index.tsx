import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useGetCurrentUser,
  useListMaterialRequests,
  useListPurchaseOrders,
} from "@workspace/api-client-react";
import { MobileApprovalCard, MobileApprovalItem } from "@/components/mobile/MobileApprovalCard";
import { DprRegisterPanel } from "@/components/field/DprRegisterPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { RefreshCw, CheckCircle2, ShieldCheck } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { cn } from "@/lib/utils";

export default function ApprovalsPage() {
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();
  const { terminology, isModuleEnabled } = useTenantConfig();
  const projectLabel = terminology.projectLabel || "Project";
  const siteLabel = terminology.siteLabel || "Site";
  const dprLabel = terminology.dprLabel || "DPR Reports";
  const materialLabel = terminology.materialLabel || "Material Requests";
  const procurementEnabled = isModuleEnabled("procurement");
  const dprEnabled = isModuleEnabled("dpr");
  const financeEnabled = isModuleEnabled("finance");
  const role = (user?.activeRole as string) || "viewer";
  const canApprove = ["admin", "super_admin", "project_manager", "accountant"].includes(role);
  const [filterType, setFilterType] = useState<string>("all");

  const {
    data: materialRequests,
    isLoading: mrLoading,
    refetch: refetchMrs,
  } = useListMaterialRequests({ query: { enabled: canApprove && procurementEnabled } as any });

  const {
    data: purchaseOrders,
    isLoading: poLoading,
    refetch: refetchPos,
  } = useListPurchaseOrders({ query: { enabled: canApprove && procurementEnabled } as any });

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: isSummaryError,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ["approvals_summary"],
    queryFn: async () => {
      const res = await fetch("/api/approvals/summary", { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
    enabled: canApprove,
  });

  const handleRefresh = () => {
    void refetchSummary();
    void refetchMrs();
    void refetchPos();
    void queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
  };

  const categoryTabs = useMemo(() => {
    const tabs: Array<{ key: string; label: string }> = [{ key: "all", label: "All Pending" }];
    if (dprEnabled) tabs.push({ key: "dpr", label: dprLabel });
    if (procurementEnabled) tabs.push({ key: "material_request", label: `${materialLabel} Indents` });
    if (financeEnabled) {
      tabs.push({ key: "expense", label: `${siteLabel} Expenses` });
      tabs.push({ key: "ra_bill", label: "RA Bills" });
      tabs.push({ key: "variation_order", label: "Variation Orders" });
      tabs.push({ key: "measurement_book", label: "Measurement Books" });
    }
    if (procurementEnabled) tabs.push({ key: "purchase_order", label: "Purchase Orders" });
    if (dprEnabled) tabs.push({ key: "dpr_register", label: `All ${dprLabel} List` });
    return tabs;
  }, [dprEnabled, procurementEnabled, financeEnabled, dprLabel, materialLabel, siteLabel]);

  const approvalItems = useMemo<MobileApprovalItem[]>(() => {
    const items: MobileApprovalItem[] = [];

    if (dprEnabled) {
      (summary?.dprs || []).forEach((dpr: any) => {
        items.push({
          id: dpr.id,
          type: "dpr",
          title: dpr.title || dpr.workDoneSummary || dprLabel,
          referenceNumber: `DPR-${String(dpr.id).padStart(4, "0")}`,
          projectName: dpr.projectName || `${projectLabel} #${dpr.projectId}`,
          requesterOrVendor: `Submitted by ${dpr.submittedBy || "Field Team"}`,
          amountOrQuantity: `${dpr.totalLabour || dpr.laborHeadcount || 0} workers`,
          status: dpr.status || "submitted",
          details: dpr.workExecuted || dpr.workDoneSummary || dpr.notes,
          photos: Array.isArray(dpr.photos) ? dpr.photos.map((p: any) => p?.url || p).filter(Boolean) : undefined,
        });
      });
    }

    if (financeEnabled) {
      (summary?.expenses || []).forEach((exp: any) => {
        items.push({
          id: exp.id,
          type: "expense",
          title: exp.title || exp.notes || "Expense Claim",
          referenceNumber: `EXP-${String(exp.id).padStart(4, "0")}`,
          projectName: exp.projectName || `${projectLabel} #${exp.projectId}`,
          requesterOrVendor: `Claimed by ${exp.submittedBy || "Team Member"}`,
          amountOrQuantity: formatMoney(exp.amount || 0),
          status: exp.status || "submitted",
          details: exp.notes,
        });
      });

      (summary?.raBills || []).forEach((ra: any) => {
        items.push({
          id: ra.id,
          type: "ra_bill",
          title: ra.title || "Running Account Bill",
          referenceNumber: ra.billNumber || `RA-${String(ra.id).padStart(4, "0")}`,
          projectName: ra.projectName || `${projectLabel} #${ra.projectId}`,
          requesterOrVendor: "Progressive Billing Certification",
          amountOrQuantity: formatMoney(ra.amount || 0),
          status: ra.status || "submitted",
        });
      });

      (summary?.variationOrders || []).forEach((vo: any) => {
        items.push({
          id: vo.id,
          type: "variation_order",
          title: vo.title || "Variation Order",
          referenceNumber: vo.referenceNumber || `VO-${String(vo.id).padStart(4, "0")}`,
          projectName: vo.projectName || `${projectLabel} #${vo.projectId}`,
          requesterOrVendor: vo.status === "pm_approved" ? "Awaiting Client Sign-Off" : "Awaiting PM Approval",
          amountOrQuantity: formatMoney(vo.amount || 0),
          status: vo.status || "submitted",
          details: vo.notes,
        });
      });

      (summary?.measurementBooks || []).forEach((mb: any) => {
        items.push({
          id: mb.id,
          type: "measurement_book",
          title: mb.title || "Measurement Book",
          referenceNumber: mb.referenceNumber || `MB-${String(mb.id).padStart(4, "0")}`,
          projectName: mb.projectName || `${projectLabel} #${mb.projectId}`,
          requesterOrVendor: mb.status === "verified" ? "Ready to Certify" : "Measurement Verification",
          amountOrQuantity: Number(mb.amount || 0) > 0 ? formatMoney(mb.amount) : "Qty Verification",
          status: mb.status || "submitted",
          details: mb.notes,
        });
      });
    }

    if (procurementEnabled) {
      (materialRequests || [])
        .filter((mr) => mr.status === "pending" || (mr.status as string) === "submitted")
        .forEach((mr) => {
          items.push({
            id: mr.id,
            type: "material_request",
            title: mr.title || mr.description || "Material Requisition",
            referenceNumber: `MR-${String(mr.id).padStart(4, "0")}`,
            projectName: mr.projectName || `${projectLabel} #${mr.projectId}`,
            requesterOrVendor: `Requested by ${mr.createdByName || "Field Team"}`,
            amountOrQuantity: `${mr.quantity || 0} ${mr.unit || "Nos"}`,
            status: mr.status,
          });
        });

      (purchaseOrders || [])
        .filter((po) => po.status === "issued" || po.status === "draft")
        .forEach((po) => {
          items.push({
            id: po.id,
            type: "purchase_order",
            title: po.description || "Purchase Order",
            referenceNumber: po.poNumber || `PO-${po.id}`,
            projectName: po.projectName || `${projectLabel} #${po.projectId}`,
            requesterOrVendor: po.vendorName || "Vendor",
            amountOrQuantity: formatMoney(po.totalAmount || 0),
            status: po.status,
          });
        });
    }

    return items;
  }, [summary, materialRequests, purchaseOrders, projectLabel, dprLabel, dprEnabled, financeEnabled, procurementEnabled]);

  const filteredItems = useMemo(
    () => (filterType === "all" ? approvalItems : approvalItems.filter((item) => item.type === filterType)),
    [approvalItems, filterType]
  );

  const isLoading = summaryLoading || mrLoading || poLoading;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <h1 className="text-3xl font-bold tracking-tight">Approvals Queue</h1>
            <Badge variant="secondary" className="font-mono">
              {approvalItems.length} Pending
            </Badge>
          </div>
          <p className="text-muted-foreground text-sm mt-1">
            Review and sign off DPRs, requisitions, expenses, RA bills, and purchase orders across your {projectLabel.toLowerCase()}s.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isLoading} className="gap-1.5 self-start sm:self-auto">
          <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
          Refresh Queue
        </Button>
      </div>

      {!canApprove ? (
        <div className="space-y-4">
          <Card className="border-dashed">
            <CardContent className="py-6 text-center text-xs text-muted-foreground">
              Your current role ({role.replace(/_/g, " ")}) can track your site DPR logs below. Sign-off actions require PM / Admin / Finance access.
            </CardContent>
          </Card>
          <DprRegisterPanel />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            {categoryTabs.map((tab) => {
              const count =
                tab.key === "all"
                  ? approvalItems.length
                  : approvalItems.filter((i) => i.type === tab.key).length;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterType(tab.key)}
                  className={cn(
                    "px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors flex items-center gap-1.5",
                    filterType === tab.key
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground hover:text-foreground border-border"
                  )}
                >
                  <span>{tab.label}</span>
                  {tab.key !== "dpr_register" && (
                    <span className="font-mono text-[11px] opacity-80">({count})</span>
                  )}
                </button>
              );
            })}
          </div>

          {filterType === "dpr_register" ? (
            <DprRegisterPanel />
          ) : isSummaryError ? (
            <Card className="border-destructive/40 bg-destructive/5">
              <CardContent className="p-6 text-center space-y-3">
                <p className="text-sm font-medium text-destructive">
                  {formatFriendlyErrorMessage(summaryError, "Unable to load pending approvals right now.")}
                </p>
                <Button size="sm" variant="outline" onClick={() => refetchSummary()}>
                  Try Again
                </Button>
              </CardContent>
            </Card>
          ) : isLoading ? (
            <div className="p-12 text-center text-sm text-muted-foreground">
              Loading pending approvals...
            </div>
          ) : filteredItems.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-14 text-center space-y-2">
                <CheckCircle2 className="h-9 w-9 text-emerald-500 mx-auto opacity-80" />
                <p className="font-semibold text-foreground">All caught up!</p>
                <p className="text-xs text-muted-foreground">
                  No pending items awaiting your sign-off in this category.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredItems.map((item) => (
                <MobileApprovalCard
                  key={`${item.type}-${item.id}`}
                  item={item}
                  onActionComplete={handleRefresh}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
