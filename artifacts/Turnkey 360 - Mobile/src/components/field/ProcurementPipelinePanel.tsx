import { useMemo, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { formatMoney } from "@/lib/currency";
import { formatFriendlyErrorMessage, parseJsonResponseSafely } from "@/lib/authFetch";
import { cn } from "@/lib/utils";
import { ArrowUpRight, CheckCircle2, Truck, Warehouse, XCircle } from "lucide-react";

export function ProcurementPipelinePanel({
  mode,
  materialRequests = [],
  purchaseOrders = [],
  isLoading = false,
  searchQuery = "",
  showProcessPoLink = false,
  renderExtraOrderActions,
}: {
  mode: "indents" | "orders";
  materialRequests?: any[];
  purchaseOrders?: any[];
  isLoading?: boolean;
  searchQuery?: string;
  showProcessPoLink?: boolean;
  renderExtraOrderActions?: (po: any) => ReactNode;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();
  const { terminology } = useTenantConfig();
  const projectLabel = terminology.projectLabel || "Project";
  const materialLabel = terminology.materialLabel || "Material";

  const role = String(user?.activeRole || "viewer");
  const canApproveMr = ["admin", "super_admin", "project_manager"].includes(role);
  const canProcessProcurement = ["admin", "super_admin", "procurement_officer"].includes(role);

  const [mrFilter, setMrFilter] = useState<string>("all");
  const [poFilter, setPoFilter] = useState<string>("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();

  const runAction = async (key: string, url: string, body: any, successTitle: string) => {
    setBusyKey(key);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      await parseJsonResponseSafely(res);
      toast({ title: successTitle });
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: formatFriendlyErrorMessage(err, "Unable to update procurement record."),
        variant: "destructive",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const filteredMrs = useMemo(() => {
    const list = Array.isArray(materialRequests) ? materialRequests : [];
    return list.filter((m: any) => {
      const st = String(m.status || "pending").toLowerCase();
      if (mrFilter === "approved" && st !== "approved") return false;
      if (mrFilter === "pending" && !["pending", "submitted"].includes(st)) return false;
      if (mrFilter === "history" && !["fulfilled", "rejected"].includes(st)) return false;
      return !q || (m.title || "").toLowerCase().includes(q) || (m.projectName || "").toLowerCase().includes(q);
    });
  }, [materialRequests, mrFilter, q]);

  const filteredPos = useMemo(() => {
    const list = Array.isArray(purchaseOrders) ? purchaseOrders : [];
    return list.filter((po: any) => {
      const st = String(po.status || "issued").toLowerCase();
      if (poFilter !== "all" && st !== poFilter) return false;
      return (
        !q ||
        (po.poNumber || "").toLowerCase().includes(q) ||
        (po.vendorName || "").toLowerCase().includes(q) ||
        (po.projectName || "").toLowerCase().includes(q)
      );
    });
  }, [purchaseOrders, poFilter, q]);

  if (mode === "indents") {
    const approvedCount = materialRequests.filter((r: any) => r.status === "approved").length;
    const pendingCount = materialRequests.filter((r: any) => ["pending", "submitted"].includes(String(r.status || ""))).length;
    const historyCount = materialRequests.filter((r: any) => ["fulfilled", "rejected"].includes(String(r.status || ""))).length;

    return (
      <div className="space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { key: "all", label: `All (${materialRequests.length})` },
            { key: "approved", label: `Ready for PO Office (${approvedCount})` },
            { key: "pending", label: `Awaiting PM (${pendingCount})` },
            { key: "history", label: `Fulfilled / Closed (${historyCount})` },
          ].map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setMrFilter(pill.key)}
              className={cn(
                "px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 transition-colors",
                mrFilter === pill.key
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card text-muted-foreground border-border"
              )}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Loading {materialLabel.toLowerCase()} requests...</div>
        ) : filteredMrs.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-dashed">
            No {materialLabel.toLowerCase()} requests in this stage.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredMrs.map((mr: any) => {
              const mrStatus = String(mr.status || "pending").toLowerCase();
              const isBusy = busyKey?.startsWith(`mr-${mr.id}-`);
              return (
                <Card key={mr.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                  <CardContent className="p-3.5 sm:p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-foreground truncate">
                            {mr.title || mr.materialName || `${materialLabel} Indent`}
                          </span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] uppercase font-bold",
                              mrStatus === "approved" || mrStatus === "fulfilled"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : mrStatus === "rejected"
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : "bg-amber-50 text-amber-700 border-amber-200"
                            )}
                          >
                            {mrStatus === "approved" ? "PM Approved · Ready" : mrStatus.replace(/_/g, " ")}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            MR-{String(mr.id).padStart(4, "0")}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">
                          {mr.projectName || `${projectLabel} #${mr.projectId}`} · Qty: {mr.quantity} {mr.unit || "Nos"}
                          {mr.createdByName ? ` · Req by ${mr.createdByName}` : ""}
                        </p>
                        {mrStatus === "rejected" && (mr.rejectionReason || mr.notes) && (
                          <p className="text-[11px] text-rose-600 mt-0.5">Reason: {mr.rejectionReason || mr.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        {canApproveMr && (mrStatus === "pending" || mrStatus === "submitted") && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              className="h-7 sm:h-8 text-[11px] sm:text-xs text-rose-600 border-rose-200"
                              onClick={() => {
                                const reason = window.prompt("Reason for rejecting indent:", "Verify stock or specs");
                                if (reason === null) return;
                                void runAction(`mr-${mr.id}-rej`, `/api/material-requests/${mr.id}/reject`, { reason }, "Material Request Rejected");
                              }}
                            >
                              <XCircle className="w-3 h-3 mr-1" /> Reject
                            </Button>
                            <Button
                              size="sm"
                              disabled={isBusy}
                              className="h-7 sm:h-8 text-[11px] sm:text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                              onClick={() => void runAction(`mr-${mr.id}-app`, `/api/material-requests/${mr.id}/approve`, {}, "Indent Approved")}
                            >
                              <CheckCircle2 className="w-3 h-3 mr-1" /> Approve Indent
                            </Button>
                          </>
                        )}

                        {canProcessProcurement && mrStatus === "approved" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={isBusy}
                              className="h-7 sm:h-8 text-[11px] sm:text-xs"
                              onClick={() =>
                                void runAction(
                                  `mr-${mr.id}-tr`,
                                  `/api/material-requests/${mr.id}/transfer`,
                                  { quantity: Number(mr.quantity || 1) },
                                  "Warehouse Transfer Initiated"
                                )
                              }
                            >
                              <Warehouse className="w-3 h-3 mr-1" /> Store Transfer
                            </Button>
                            <Button
                              size="sm"
                              disabled={isBusy}
                              className="h-7 sm:h-8 text-[11px] sm:text-xs bg-teal-600 hover:bg-teal-700 text-white"
                              onClick={() =>
                                void runAction(
                                  `mr-${mr.id}-rfq`,
                                  "/api/rfqs",
                                  { projectId: mr.projectId, materialRequestId: mr.id, title: `RFQ: ${mr.title}` },
                                  "RFQ Floated to Vendors"
                                )
                              }
                            >
                              Float RFQ
                            </Button>
                          </>
                        )}

                        {showProcessPoLink && (
                          <Link href="/procurement/orders?tab=mrs">
                            <Button size="sm" variant="outline" className="h-7 sm:h-8 text-[11px] sm:text-xs gap-1">
                              <span>Process PO</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Orders Mode
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {[
          { key: "all", label: "All POs" },
          { key: "draft", label: "Draft" },
          { key: "issued", label: "Issued" },
          { key: "acknowledged", label: "Confirmed" },
          { key: "in_transit", label: "In Transit" },
          { key: "delivered", label: "Delivered" },
        ].map((pill) => (
          <button
            key={pill.key}
            type="button"
            onClick={() => setPoFilter(pill.key)}
            className={cn(
              "px-2.5 py-1 rounded-full text-[11px] font-semibold border shrink-0 transition-colors",
              poFilter === pill.key
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-card text-muted-foreground border-border"
            )}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading purchase orders...</div>
      ) : filteredPos.length === 0 ? (
        <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-dashed">
          No purchase orders found.
        </div>
      ) : (
        <div className="space-y-2">
          {filteredPos.map((po: any) => {
            const poStatus = String(po.status || "issued").toLowerCase();
            const isBusy = busyKey?.startsWith(`po-${po.id}-`);
            return (
              <Card key={po.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-primary">
                          {po.poNumber || `PO-${po.id}`}
                        </span>
                        <span className="text-xs font-bold text-foreground truncate">
                          · {po.vendorName || "Vendor"}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {po.projectName || `${projectLabel} #${po.projectId}`} · {formatMoney(po.totalAmount)}
                      </p>
                    </div>
                    <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                      {poStatus.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  {((canProcessProcurement && ["draft", "issued", "acknowledged", "in_transit"].includes(poStatus)) ||
                    renderExtraOrderActions) && (
                    <div className="flex items-center justify-end gap-1.5 flex-wrap pt-1 border-t border-border/50">
                      {canProcessProcurement && poStatus === "draft" && (
                        <Button
                          size="sm"
                          disabled={isBusy}
                          className="h-7 text-[11px] bg-blue-600 hover:bg-blue-700 text-white"
                          onClick={() => void runAction(`po-${po.id}-iss`, `/api/purchase-orders/${po.id}/issue`, {}, "PO Issued to Vendor")}
                        >
                          Issue PO
                        </Button>
                      )}
                      {canProcessProcurement && poStatus === "issued" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          className="h-7 text-[11px]"
                          onClick={() => void runAction(`po-${po.id}-ack`, `/api/purchase-orders/${po.id}/acknowledge`, {}, "Vendor Acceptance Confirmed")}
                        >
                          Mark Vendor Confirmed
                        </Button>
                      )}
                      {canProcessProcurement && (poStatus === "acknowledged" || poStatus === "in_transit") && (
                        <Button
                          size="sm"
                          disabled={isBusy}
                          className="h-7 text-[11px] bg-purple-600 hover:bg-purple-700 text-white"
                          onClick={() => void runAction(`po-${po.id}-rec`, `/api/purchase-orders/${po.id}/receive`, {}, "Arrived at Destination")}
                        >
                          <Truck className="w-3 h-3 mr-1" /> Mark Arrived
                        </Button>
                      )}
                      {renderExtraOrderActions?.(po)}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
