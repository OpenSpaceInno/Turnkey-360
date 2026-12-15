import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useListMaterialRequests,
  useListPurchaseOrders,
} from "@workspace/api-client-react";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/currency";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingCart,
  Package,
  Truck,
  ArrowUpRight,
  CheckCircle2,
  Scale,
} from "lucide-react";

const INR = (v: number) => formatMoney(v);

interface ProcurementPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function ProcurementPwaView(_props: ProcurementPwaViewProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: materialRequestsRaw, refetch: refetchMrs } = useListMaterialRequests();
  const { data: purchaseOrdersRaw, refetch: refetchPos } = useListPurchaseOrders();

  const { data: rfqsRaw, refetch: refetchRfqs } = useQuery<any[]>({
    queryKey: ["rfqs_list"],
    queryFn: async () => {
      const res = await fetch("/api/rfqs", { credentials: "include" });
      return res.ok ? res.json() : [];
    },
  });
  const materialRequests = Array.isArray(materialRequestsRaw) ? materialRequestsRaw : [];
  const purchaseOrders = Array.isArray(purchaseOrdersRaw) ? purchaseOrdersRaw : [];
  const rfqs = Array.isArray(rfqsRaw) ? rfqsRaw : [];

  const approvedMrs = (materialRequests || []).filter((mr: any) => mr.status === "approved");
  const activeRfqs = (rfqs || []).filter((r: any) =>
    ["draft", "sent", "quotes_received"].includes(String(r.status || ""))
  );
  const openPos = (purchaseOrders || []).filter(
    (po: any) => !["inspected", "cancelled"].includes(String(po.status || ""))
  );

  const handleTransferFromMr = async (mr: any) => {
    try {
      const res = await fetch(`/api/material-requests/${mr.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ quantity: Number(mr.quantity || 1) }),
      });
      if (!res.ok) throw new Error("Transfer initiation failed");
      toast({ title: "Warehouse Transfer Created", description: `Dispatched from store for ${mr.title}.` });
      refetchMrs();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Transfer Failed", description: err?.message, variant: "destructive" });
    }
  };

  const handleFloatRfq = async (mr: any) => {
    try {
      const res = await fetch("/api/rfqs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId: mr.projectId,
          materialRequestId: mr.id,
          title: `RFQ: ${mr.title}`,
        }),
      });
      if (!res.ok) throw new Error("Failed to float RFQ");
      toast({ title: "RFQ Created", description: `RFQ opened for ${mr.title}.` });
      refetchRfqs();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "RFQ Failed", description: err?.message, variant: "destructive" });
    }
  };

  const handleConvertRfqToPo = async (rfqId: number) => {
    try {
      const res = await fetch(`/api/rfqs/${rfqId}/convert-to-po`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to award PO");
      toast({ title: "PO Awarded", description: `${json.poNumber || "PO"} issued from lowest bid.` });
      refetchRfqs();
      refetchPos();
      queryClient.invalidateQueries();
    } catch (err: any) {
      toast({ title: "Award Failed", description: err?.message, variant: "destructive" });
    }
  };

  const kpis: PwaKpiItem[] = [
    {
      id: "approved-mrs",
      title: "Ready MRs",
      value: approvedMrs.length,
      sub: "Awaiting Transfer/RFQ",
      variant: approvedMrs.length > 0 ? "warning" : "success",
      icon: ShoppingCart,
    },
    {
      id: "open-rfqs",
      title: "Open RFQs",
      value: activeRfqs.length,
      sub: "Quotes & Compare",
      variant: "info",
      icon: Scale,
    },
    {
      id: "active-pos",
      title: "Open POs",
      value: openPos.length,
      sub: "In-transit / issued",
      variant: "default",
      icon: Truck,
    },
  ];

  return (
    <div className="space-y-4 pb-4">
      <Card className="rounded-2xl border-teal-500/20 bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 text-white shadow-sm">
        <CardContent className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-teal-300 font-semibold uppercase tracking-wider">
                Purchasing &amp; Materials
              </p>
              <h2 className="text-base font-black">Material Requests &amp; Orders</h2>
            </div>
            <Link href="/procurement/orders">
              <Button size="sm" className="h-8 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold gap-1">
                All POs <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      <PwaKpiGrid items={kpis} columns={3} />

      {/* Approved Material Requests (Top 3) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-teal-500" />
            Approved Requests Ready for Order ({approvedMrs.length})
          </h3>
          <Link href="/procurement" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {approvedMrs.length === 0 ? (
          <Card className="rounded-xl border-dashed">
            <CardContent className="p-4 text-center text-xs text-muted-foreground">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
              No unfulfilled approved MRs.
            </CardContent>
          </Card>
        ) : (
          approvedMrs.slice(0, 3).map((mr: any) => (
            <Card key={mr.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-xs truncate">{mr.title}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {mr.projectName || `Project #${mr.projectId}`} • {mr.quantity} {mr.unit}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {mr.priority || "medium"}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 h-9 rounded-xl text-xs font-semibold"
                    onClick={() => handleTransferFromMr(mr)}
                  >
                    Warehouse Transfer
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1 h-9 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white"
                    onClick={() => handleFloatRfq(mr)}
                  >
                    Float RFQ
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* RFQs Ready to Award */}
      {activeRfqs.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Active RFQs ({activeRfqs.length})
          </h3>
          {activeRfqs.slice(0, 2).map((rfq: any) => (
            <Card key={rfq.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-xs truncate">{rfq.title}</p>
                  <p className="text-[11px] text-muted-foreground capitalize">
                    Status: {String(rfq.status || "").replace(/_/g, " ")}
                  </p>
                </div>
                {rfq.status === "quotes_received" ? (
                  <Button
                    size="sm"
                    onClick={() => handleConvertRfqToPo(rfq.id)}
                    className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs shrink-0"
                  >
                    Award L1 PO
                  </Button>
                ) : (
                  <Link href="/procurement">
                    <Button size="sm" variant="outline" className="h-8 rounded-lg text-xs shrink-0">
                      Manage
                    </Button>
                  </Link>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Open POs */}
      {openPos.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Recent Purchase Orders ({openPos.length})
          </h3>
          {openPos.slice(0, 2).map((po: any) => (
            <Link key={po.id} href="/procurement/orders">
              <Card className="rounded-xl border-border/80 mb-2">
                <CardContent className="p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold">{po.poNumber}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {po.vendorName || "Vendor"} • {po.projectName || "Site"}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-bold">{INR(Number(po.totalAmount || 0))}</p>
                    <Badge variant="outline" className="text-[10px] capitalize">
                      {po.status}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
