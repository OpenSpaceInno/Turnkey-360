import { useState, useMemo, useEffect, useRef } from "react";
import { consumePendingMobileAction, MOBILE_ACTION_EVENT } from "@/lib/mobile-actions";
import { uploadFileToServer } from "@/lib/uploadFile";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useListMaterials, useListPurchaseOrders } from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { PwaActionRequiredList, PwaActionItem } from "../PwaActionRequiredList";
import { MySiteExpenseRequestsCard } from "@/components/field/MySiteExpenseRequestsCard";
import { MyMaterialRequestsCard } from "@/components/field/MyMaterialRequestsCard";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import { Link, useLocation } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import {
  Warehouse,
  Package,
  Truck,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  RotateCw,
  Camera,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

interface StorekeeperPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function StorekeeperPwaView({
  activeProject,
  onOpenProjectSheet,
}: StorekeeperPwaViewProps) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const projectId = activeProject?.id as number | undefined;

  const { data: materialsRaw, isLoading: loadingMaterials } = useListMaterials();
  const { data: purchaseOrdersRaw } = useListPurchaseOrders();
  const materials = Array.isArray(materialsRaw) ? materialsRaw : [];
  const purchaseOrders = Array.isArray(purchaseOrdersRaw) ? purchaseOrdersRaw : [];

  // Search filter
  const [searchFilter, setSearchFilter] = useState("");

  // GRN Receive Modal State
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [receiveMaterialName, setReceiveMaterialName] = useState("");
  const [receiveQty, setReceiveQty] = useState<number>(100);
  const [receiveUnit, setReceiveUnit] = useState<string>("units");
  const [challanNumber, setChallanNumber] = useState<string>(
    `DC-${Date.now().toString().slice(-6)}`
  );
  const [challanPhotoUrl, setChallanPhotoUrl] = useState<string | null>(null);
  const [uploadingChallan, setUploadingChallan] = useState(false);
  const challanCameraRef = useRef<HTMLInputElement>(null);

  // Issue Modal State
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [selectedMaterial, setSelectedMaterial] = useState<any | null>(null);
  const [issueQty, setIssueQty] = useState<number>(10);
  const [issuedTo, setIssuedTo] = useState<string>("");
  const [issueRemarks, setIssueRemarks] = useState<string>("");

  useEffect(() => {
    const handleAction = (action: string) => {
      if (action === "store_receive") {
        setReceiveModalOpen(true);
      } else if (action === "store_issue") {
        if (!selectedMaterial && materials.length > 0) {
          setSelectedMaterial(materials[0]);
        }
        setIssueModalOpen(true);
      }
    };

    const pending = consumePendingMobileAction(["store_receive", "store_issue"]);
    if (pending) handleAction(pending);

    const onEvent = (ev: Event) => {
      const action = (ev as CustomEvent)?.detail?.action;
      if (action === "store_receive" || action === "store_issue") {
        try {
          sessionStorage.removeItem("kanak_pending_mobile_action");
        } catch {}
        handleAction(action);
      }
    };
    window.addEventListener(MOBILE_ACTION_EVENT, onEvent);
    return () => window.removeEventListener(MOBILE_ACTION_EVENT, onEvent);
  }, [materials, selectedMaterial]);

  // Fetch Store Overview Data
  const {
    data: storeData,
    isLoading: loadingStore,
    refetch: refetchStore,
  } = useQuery({
    queryKey: ["store-overview", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/field/store-overview?projectId=${projectId}`);
      return parseJsonResponseSafely(res);
    },
    enabled: Boolean(projectId),
  });

  // GRN Receive Mutation
  const receiveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/field/store-receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          materialName: receiveMaterialName,
          quantity: receiveQty,
          unit: receiveUnit,
          challanNumber,
          challanPhotoUrl: challanPhotoUrl || undefined,
          notes: "Received in good condition, seal verified at gate.",
        }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: (data) => {
      toast({
        title: "⚡ GRN Received & Stock Updated!",
        description: `Challan #${data.grnNumber}: +${data.quantityReceived} into site store.`,
      });
      setReceiveModalOpen(false);
      setChallanPhotoUrl(null);
      refetchStore();
      queryClient.invalidateQueries({ queryKey: ["materials"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "Receipt Failed", description: formatFriendlyErrorMessage(err, "Failed to receive goods.") });
    },
  });

  // Issue Stock Mutation
  const issueMutation = useMutation({
    mutationFn: async () => {
      const targetMat = selectedMaterial || materials[0];
      const res = await fetch("/api/field/store-issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          materialId: targetMat?.id,
          quantity: issueQty,
          unit: targetMat?.unit || "units",
          issuedTo,
          remarks: issueRemarks,
        }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: (data) => {
      toast({
        title: "⚡ Material Issued to Site!",
        description: `Voucher #${data.issueNumber}: -${data.quantityIssued} to ${issuedTo}.`,
      });
      setIssueModalOpen(false);
      refetchStore();
      queryClient.invalidateQueries({ queryKey: ["materials"] });
    },
    onError: (err: any) => {
      toast({ variant: "destructive", title: "Issue Failed", description: formatFriendlyErrorMessage(err, "Failed to issue stock.") });
    },
  });

  // Low stock calculation
  const criticalItems = useMemo(() => {
    if (!Array.isArray(materials)) return [];
    return materials.filter(
      (m: any) =>
        Number(m.quantityOnHand ?? 0) <= Number(m.minimumStock ?? 0) &&
        Number(m.minimumStock ?? 0) > 0
    );
  }, [materials]);

  const reorderItems = useMemo(() => {
    if (!Array.isArray(materials)) return [];
    return materials.filter(
      (m: any) =>
        Number(m.quantityOnHand ?? 0) <= Number(m.reorderLevel ?? 0) &&
        Number(m.quantityOnHand ?? 0) > Number(m.minimumStock ?? 0)
    );
  }, [materials]);

  const pendingDeliveries = useMemo(() => {
    if (!Array.isArray(purchaseOrders)) return [];
    return purchaseOrders.filter((po: any) =>
      ["issued", "approved", "dispatched", "partially_delivered"].includes(String(po.status || "").toLowerCase())
    );
  }, [purchaseOrders]);

  const filteredMaterials = useMemo(() => {
    if (!Array.isArray(materials)) return [];
    if (!searchFilter.trim()) return materials;
    return materials.filter((m: any) =>
      m.name.toLowerCase().includes(searchFilter.toLowerCase())
    );
  }, [materials, searchFilter]);

  // 1. KPI Cards (Section B)
  const kpiItems: PwaKpiItem[] = [
    {
      id: "low-stock",
      title: "Buffer Shortage",
      value: `${criticalItems.length}`,
      sub: `${reorderItems.length} Reorder Soon`,
      badge: criticalItems.length > 0 ? "Critical" : "Adequate",
      variant: criticalItems.length > 0 ? "danger" : "success",
      icon: AlertTriangle,
    },
    {
      id: "catalog",
      title: "Stock Catalog",
      value: `${materials.length} Items`,
      sub: "Active Line Items",
      badge: "Yard OK",
      variant: "info",
      icon: Warehouse,
    },
    {
      id: "receipts",
      title: "Inward Receipts",
      value: `${(storeData?.recentMovements || []).filter((m: any) => m.type === "receipt").length} GRNs`,
      sub: "Recent Deliveries",
      badge: "Verified",
      variant: "success",
      icon: Truck,
      onClick: () => setReceiveModalOpen(true),
    },
    {
      id: "issues",
      title: "Site Issues",
      value: `${storeData?.summary?.todayIssuesCount ?? (storeData?.recentMovements || []).filter((m: any) => m.type === "issue").length} Vouchers`,
      sub: "Disbursed to Gangs",
      badge: "Today",
      variant: "default",
      icon: Package,
    },
  ];

  // 2. Action Required (Section C)
  const actionItems: PwaActionItem[] = [];

  criticalItems.forEach((crit: any) => {
    actionItems.push({
      id: `crit-${crit.id}`,
      title: `Critical Buffer Depleted: ${crit.name}`,
      category: "Stock Buffer Alert",
      description: `Only ${crit.quantityOnHand} ${crit.unit} on site. Minimum buffer required: ${crit.minimumStock} ${crit.unit}.`,
      urgency: "critical",
      timeAgo: "Stockout Alert",
      actionLabel: "Receive GRN",
      onAction: () => {
        setReceiveMaterialName(crit.name);
        setReceiveUnit(crit.unit);
        setReceiveModalOpen(true);
      },
    });
  });

  if (!projectId) {
    return (
      <NoProjectAssignedCard
        roleLabel="your Storekeeper account"
        onCheckStatus={onOpenProjectSheet}
        secondaryActionLabel="Site Stock"
        secondaryActionHref="/procurement/stock"
      />
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Compact Store Summary Card */}
      <Card
        onClick={() => setLocation("/procurement/stock")}
        className="rounded-2xl border-slate-800 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white p-4 shadow-sm cursor-pointer active:scale-[0.99] transition-all"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-300">
              Site Store · {activeProject.name}
            </span>
            <h3 className="text-base font-bold text-white mt-0.5 truncate">
              {materials.length} Stock Items
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Low Stock:{" "}
              <strong className={criticalItems.length > 0 ? "text-rose-400" : "text-emerald-400"}>
                {criticalItems.length > 0 ? `${criticalItems.length} Need Reorder` : "All Healthy"}
              </strong>
            </p>
          </div>
          <span className="text-xs font-semibold text-indigo-200 flex items-center gap-0.5 shrink-0">
            Stock <ArrowUpRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </Card>

      <PwaKpiGrid
        items={kpiItems.map((k) => ({
          ...k,
          onClick:
            k.onClick ||
            (() => setLocation(k.id === "receipts" ? "/procurement/orders" : "/procurement/stock")),
        }))}
        columns={2}
      />

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Store Alerts ({actionItems.length})
          </h4>
          <Link href="/procurement/stock" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            Open Full Stock <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <PwaActionRequiredList title="Action Required" items={actionItems.slice(0, 3)} />
      </div>

      <MySiteExpenseRequestsCard
        projectId={projectId}
        compact
        maxItems={3}
        title="My Store Expense Requests"
      />

      <MyMaterialRequestsCard
        projectId={projectId}
        compact
        maxItems={3}
        title="Store Material Indents"
      />

      {/* Receive GRN Modal */}
      <Dialog open={receiveModalOpen} onOpenChange={setReceiveModalOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Inward Goods Receipt (GRN)</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Record physical delivery of materials verified at the site entrance gate.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="text-muted-foreground block mb-1">Material Name</label>
              <Input
                value={receiveMaterialName}
                onChange={(e) => setReceiveMaterialName(e.target.value)}
                placeholder="e.g., Primary material or component"
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-muted-foreground block mb-1">Quantity Received</label>
                <Input
                  type="number"
                  value={receiveQty}
                  onChange={(e) => setReceiveQty(Number(e.target.value))}
                  className="h-8 text-xs font-mono font-bold"
                />
              </div>
              <div>
                <label className="text-muted-foreground block mb-1">Unit</label>
                <Input
                  value={receiveUnit}
                  onChange={(e) => setReceiveUnit(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-muted-foreground block mb-1">Supplier Delivery Challan #</label>
              <Input
                value={challanNumber}
                onChange={(e) => setChallanNumber(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>

            <div>
              <label className="text-muted-foreground block mb-1">Challan Photo (Optional)</label>
              <input
                ref={challanCameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingChallan(true);
                  try {
                    const uploaded = await uploadFileToServer(file);
                    setChallanPhotoUrl(uploaded.url);
                    toast({ title: "Challan Photo Attached", description: uploaded.name });
                  } catch (err: any) {
                    toast({
                      variant: "destructive",
                      title: "Upload Failed",
                      description: formatFriendlyErrorMessage(err, "Could not attach challan photo"),
                    });
                  } finally {
                    setUploadingChallan(false);
                    e.target.value = "";
                  }
                }}
              />
              {challanPhotoUrl ? (
                <div className="relative rounded-xl overflow-hidden border aspect-video bg-muted/40">
                  <ResolvedImage
                    src={challanPhotoUrl}
                    alt="Delivery Challan"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setChallanPhotoUrl(null)}
                    className="absolute top-1.5 right-1.5 bg-rose-600 text-white rounded-full p-1"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingChallan}
                  onClick={() => challanCameraRef.current?.click()}
                  className="w-full h-9 text-xs gap-1.5 border-dashed"
                >
                  <Camera className="w-3.5 h-3.5 text-teal-600" />
                  {uploadingChallan ? "Uploading..." : "Take Challan Photo"}
                </Button>
              )}
            </div>
          </div>
          <DialogFooter className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setReceiveModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={receiveMutation.isPending || !receiveMaterialName.trim() || receiveQty <= 0}
              onClick={() => receiveMutation.mutate()}
              className="bg-teal-600 hover:bg-teal-700 text-white font-bold"
            >
              {receiveMutation.isPending ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : "Post to Stock"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Issue Stock Modal */}
      <Dialog open={issueModalOpen} onOpenChange={setIssueModalOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Issue Material to Site Gang</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Disburse yard materials to trade foremen against verified work packages.
            </DialogDescription>
          </DialogHeader>
          {materials.length === 0 && !selectedMaterial ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              No stock items available in store yet. Record a GRN first.
            </div>
          ) : (
            <div className="space-y-3 py-2 text-xs">
              {materials.length > 0 && (
                <div>
                  <label className="text-muted-foreground block mb-1">Material</label>
                  <select
                    value={selectedMaterial?.id || materials[0]?.id || ""}
                    onChange={(e) => {
                      const found = materials.find((m: any) => String(m.id) === e.target.value);
                      if (found) setSelectedMaterial(found);
                    }}
                    className="w-full h-9 rounded-lg border border-input bg-background px-2.5 text-xs font-medium"
                  >
                    {materials.map((m: any) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.quantityOnHand ?? 0} {m.unit})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(selectedMaterial || materials[0]) && (
                <>
                  <div className="p-2.5 rounded-xl bg-muted/40 border">
                    <span className="font-bold text-foreground block">{(selectedMaterial || materials[0]).name}</span>
                    <span className="text-[11px] text-muted-foreground">
                      Available in store:{" "}
                      <strong className="text-foreground">
                        {(selectedMaterial || materials[0]).quantityOnHand} {(selectedMaterial || materials[0]).unit}
                      </strong>
                    </span>
                  </div>

                  <div>
                    <label className="text-muted-foreground block mb-1">
                      Quantity to Issue ({(selectedMaterial || materials[0]).unit})
                    </label>
                    <Input
                      type="number"
                      value={issueQty}
                      onChange={(e) => setIssueQty(Number(e.target.value))}
                      className="h-8 text-xs font-mono font-bold"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="text-muted-foreground block mb-1">Issued To (Crew Lead / Supervisor)</label>
                <Input
                  value={issuedTo}
                  onChange={(e) => setIssuedTo(e.target.value)}
                  placeholder="e.g., Lead Technician / Crew A"
                  className="h-8 text-xs font-semibold"
                />
              </div>

              <div>
                <label className="text-muted-foreground block mb-1">Purpose / Remarks</label>
                <Input
                  value={issueRemarks}
                  onChange={(e) => setIssueRemarks(e.target.value)}
                  placeholder="Work zone or batch reference"
                  className="h-8 text-xs"
                />
              </div>
            </div>
          )}
          <DialogFooter className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setIssueModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={issueMutation.isPending || !(selectedMaterial || materials[0])?.id || issueQty <= 0}
              onClick={() => issueMutation.mutate()}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {issueMutation.isPending ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : "Generate Voucher"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

