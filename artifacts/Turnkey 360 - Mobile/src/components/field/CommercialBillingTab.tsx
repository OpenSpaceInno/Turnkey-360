import React, { useState } from "react";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FileCheck2,
  FileSpreadsheet,
  Coins,
  Building2,
  CheckCircle2,
  Clock,
  Plus,
  ShieldCheck,
  Percent,
  Download,
  Receipt,
  FileSignature,
  Layers,
  ChevronRight,
  TrendingUp,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

interface CommercialBillingTabProps {
  projectId: number;
}

export const CommercialBillingTab: React.FC<CommercialBillingTabProps> = ({ projectId }) => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"work_orders" | "ipc" | "retention" | "mb">("work_orders");
  const [selectedTrade, setSelectedTrade] = useState<string>("all");
  const [isCreateWoModalOpen, setIsCreateWoModalOpen] = useState(false);
  const [selectedRaBillId, setSelectedRaBillId] = useState<number | null>(null);
  const [isReleaseModalOpen, setIsReleaseModalOpen] = useState(false);
  const [selectedRetentionItem, setSelectedRetentionItem] = useState<any | null>(null);
  const [releaseAmount, setReleaseAmount] = useState<string>("");
  const [releaseRef, setReleaseRef] = useState<string>("");

  // Work order form state
  const [woForm, setWoForm] = useState({
    title: "",
    trade: "HVAC",
    vendorId: "",
    scopeOfWork: "",
    contractAmount: "",
    retentionPercent: "5.00",
    tdsRatePercent: "2.00",
    mobilizationAdvance: "0",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: "",
    items: [
      {
        itemCode: "ITM-01",
        description: "",
        quantity: "100",
        unit: "sqft",
        unitRate: "500",
      },
    ],
  });

  const { data: vendors = [] } = useQuery<any[]>({
    queryKey: ["/api/vendors"],
    queryFn: async () => {
      const res = await fetch("/api/vendors", { credentials: "include" });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : data?.vendors ?? [];
    },
  });

  // Query Subcontractor Work Orders
  const { data: workOrders = [], isLoading: isWOsLoading, isError: isWOsError, error: wosError, refetch: refetchWOs } = useQuery({
    queryKey: ["commercial-work-orders", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/commercial-billing/work-orders?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Query RA Bills for project to select IPC
  const { data: raBills = [] } = useQuery({
    queryKey: ["ra-bills-for-ipc", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await res.json();
      return data.raBills || [];
    },
  });

  // Query IPC detail for selected RA bill
  const effectiveRaId = selectedRaBillId ?? raBills[0]?.id ?? null;
  const { data: ipc, isLoading: isIpcLoading } = useQuery({
    queryKey: ["commercial-ipc", effectiveRaId],
    queryFn: async () => {
      const res = await fetch(`/api/commercial-billing/ipc/${effectiveRaId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
    enabled: !!effectiveRaId,
  });

  // Query Retention Money Register
  const { data: retentionData, isLoading: isRetentionLoading, isError: isRetentionError, error: retentionError, refetch: refetchRetention } = useQuery({
    queryKey: ["commercial-retention", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/commercial-billing/retention?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Query Measurement Books for MB -> RA Bill workflow
  const { data: measurementBooks = [] } = useQuery({
    queryKey: ["measurement-books", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/measurement-books?projectId=${projectId}`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : data?.measurementBooks ?? [];
    },
  });

  const certifyMbMutation = useMutation({
    mutationFn: async (mbId: number) => {
      const res = await fetch(`/api/measurement-books/${mbId}/certify`, { method: "POST", credentials: "include" });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["measurement-books", projectId] });
      queryClient.invalidateQueries({ queryKey: ["measurement-books"] });
    },
  });

  const convertMbToRaMutation = useMutation({
    mutationFn: async (mbId: number) => {
      const res = await fetch(`/api/measurement-books/${mbId}/convert-to-ra-bill`, { method: "POST", credentials: "include" });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["measurement-books", projectId] });
      queryClient.invalidateQueries({ queryKey: ["measurement-books"] });
      queryClient.invalidateQueries({ queryKey: ["ra-bills-for-ipc", projectId] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setActiveTab("ipc");
    },
  });

  // Create WO Mutation
  const createWoMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/commercial-billing/work-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["commercial-work-orders", projectId] });
      setIsCreateWoModalOpen(false);
      setWoForm({
        title: "",
        trade: "HVAC",
        vendorId: "",
        scopeOfWork: "",
        contractAmount: "",
        retentionPercent: "5.00",
        tdsRatePercent: "2.00",
        mobilizationAdvance: "0",
        startDate: new Date().toISOString().slice(0, 10),
        endDate: "",
        items: [{ itemCode: "ITM-01", description: "", quantity: "100", unit: "sqft", unitRate: "500" }],
      });
    },
  });

  // Transition WO status
  const updateWoStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await fetch(`/api/commercial-billing/work-orders/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Failed to update status");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["commercial-work-orders", projectId] });
    },
  });

  // Certify IPC Mutation
  const certifyIpcMutation = useMutation({
    mutationFn: async ({ billId, action }: { billId: number; action: string }) => {
      const res = await fetch(`/api/commercial-billing/ipc/${billId}/certify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error("Failed to certify IPC");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["commercial-ipc", effectiveRaId] });
      queryClient.invalidateQueries({ queryKey: ["commercial-retention", projectId] });
      queryClient.invalidateQueries({ queryKey: ["ra-bills-for-ipc", projectId] });
    },
  });

  // Release Retention Mutation
  const releaseRetentionMutation = useMutation({
    mutationFn: async ({ id, releaseAmount, releaseReference }: any) => {
      const res = await fetch(`/api/commercial-billing/retention/${id}/release`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ releaseAmount, releaseReference }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["commercial-retention", projectId] });
      setIsReleaseModalOpen(false);
      setSelectedRetentionItem(null);
      setReleaseAmount("");
      setReleaseRef("");
    },
  });

  const filteredWOs =
    selectedTrade === "all" ? workOrders : workOrders.filter((w: any) => w.trade?.toLowerCase() === selectedTrade.toLowerCase());

  const totalWoCommitment = workOrders.reduce((sum: number, w: any) => sum + Number(w.contractAmount || 0), 0);
  const retentionSummary = retentionData?.summary || {
    totalClientWithheld: 0,
    totalSubcontractorWithheld: 0,
    totalReleased: 0,
    netActiveRetentionPool: 0,
  };

  const handleAddItem = () => {
    setWoForm({
      ...woForm,
      items: [
        ...woForm.items,
        {
          itemCode: `ITM-0${woForm.items.length + 1}`,
          description: "",
          quantity: "100",
          unit: "sqft",
          unitRate: "500",
        },
      ],
    });
  };

  const handleRemoveItem = (index: number) => {
    if (woForm.items.length <= 1) return;
    setWoForm({
      ...woForm,
      items: woForm.items.filter((_, i) => i !== index),
    });
  };

  return (
    <div className="space-y-6">
      {(isWOsError || isRetentionError) && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>
            {formatFriendlyErrorMessage(wosError || retentionError, "Unable to load commercial billing data right now.")}
          </span>
          <Button size="sm" variant="outline" onClick={() => { refetchWOs(); refetchRetention(); }}>
            Retry
          </Button>
        </div>
      )}
      {/* Top Commercial Header & KPIs */}
      <div className="rounded-xl border border-slate-200 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-lg">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-300">
                Turnkey 360° Commercial Suite
              </span>
              <span className="rounded-md bg-emerald-500/20 px-2.5 py-1 text-xs font-medium text-emerald-300">
                CPWD & FIDIC Compliant
              </span>
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">Commercial Billing & Subcontractor Contracts</h2>
            <p className="mt-1 text-sm text-slate-300">
              Work Order lifecycle, itemized Interim Payment Certificates (IPC), and statutory Retention ledger.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={() => setIsCreateWoModalOpen(true)}
              className="bg-amber-500 text-slate-950 hover:bg-amber-400 font-semibold gap-1.5 shadow-md"
            >
              <Plus className="h-4 w-4" /> Issue Subcontract WO
            </Button>
          </div>
        </div>

        {/* Commercial Metric Highlights */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-slate-800 pt-6 sm:grid-cols-4">
          <div className="rounded-lg bg-slate-800/60 p-3">
            <div className="text-xs text-slate-400">Total Subcontract Orders</div>
            <div className="mt-1 text-xl font-bold text-white">{formatMoney(totalWoCommitment)}</div>
            <div className="text-[11px] text-slate-400">{workOrders.length} Trade Work Packages</div>
          </div>

          <div className="rounded-lg bg-slate-800/60 p-3">
            <div className="text-xs text-slate-400">Client Retention Withheld</div>
            <div className="mt-1 text-xl font-bold text-amber-300">
              {formatMoney(retentionSummary.totalClientWithheld)}
            </div>
            <div className="text-[11px] text-amber-400/90">5% Defect Liability Pool</div>
          </div>

          <div className="rounded-lg bg-slate-800/60 p-3">
            <div className="text-xs text-slate-400">Subcontractor Retention</div>
            <div className="mt-1 text-xl font-bold text-cyan-300">
              {formatMoney(retentionSummary.totalSubcontractorWithheld)}
            </div>
            <div className="text-[11px] text-cyan-400/90">Held against trade partners</div>
          </div>

          <div className="rounded-lg bg-slate-800/60 p-3">
            <div className="text-xs text-slate-400">Active Retention Balance</div>
            <div className="mt-1 text-xl font-bold text-emerald-400">
              {formatMoney(retentionSummary.netActiveRetentionPool)}
            </div>
            <div className="text-[11px] text-emerald-400/90">Net Maturity Guarantee</div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setActiveTab("work_orders")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "work_orders"
              ? "border-amber-600 text-amber-600"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileSignature className="h-4 w-4" />
          Subcontract Work Orders ({workOrders.length})
        </button>

        <button
          onClick={() => setActiveTab("ipc")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "ipc"
              ? "border-amber-600 text-amber-600"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4" />
          Interim Payment Certificate (IPC)
        </button>

        <button
          onClick={() => setActiveTab("retention")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "retention"
              ? "border-amber-600 text-amber-600"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          <Coins className="h-4 w-4" />
          Retention Money Register
        </button>

        <button
          onClick={() => setActiveTab("mb")}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === "mb"
              ? "border-amber-600 text-amber-600"
              : "border-transparent text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileCheck2 className="h-4 w-4" />
          Measurement Books ({measurementBooks.length})
        </button>
      </div>

      {/* TAB 1: SUBCONTRACTOR WORK ORDERS */}
      {activeTab === "work_orders" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {["all", "hvac", "carpentry", "electrical", "civil", "plumbing"].map((tr) => (
                <button
                  key={tr}
                  onClick={() => setSelectedTrade(tr)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition-all ${
                    selectedTrade === tr
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {tr === "all" ? "All Trades" : tr}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 font-medium">
              Showing {filteredWOs.length} of {workOrders.length} Subcontract Agreements
            </div>
          </div>

          {filteredWOs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-12 text-center">
              <FileSignature className="mx-auto h-12 w-12 text-slate-300" />
              <h3 className="mt-2 text-base font-semibold text-slate-800">No Subcontract Work Orders</h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Formalize trade work packages by issuing a subcontract work order with line items, retention, and TDS terms.
              </p>
              <Button
                onClick={() => setIsCreateWoModalOpen(true)}
                size="sm"
                className="mt-4 bg-slate-900 text-white"
              >
                Create Work Order
              </Button>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredWOs.map((wo: any) => (
                <div
                  key={wo.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-slate-300 transition-all"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-700">{wo.woNumber}</span>
                        <Badge
                          variant="outline"
                          className={
                            wo.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : wo.status === "accepted"
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : wo.status === "issued"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-slate-100 text-slate-700 border-slate-300"
                          }
                        >
                          {wo.status.toUpperCase()}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {wo.trade}
                        </Badge>
                      </div>
                      <h4 className="mt-1.5 text-base font-semibold text-slate-900">{wo.title}</h4>
                      <div className="mt-0.5 text-xs text-slate-500 flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-slate-400" />
                        <span>{wo.vendorName}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-slate-500">Contract Value</div>
                      <div className="text-lg font-bold text-slate-900">
                        {formatMoney(Math.round(Number(wo.contractAmount || 0)))}
                      </div>
                    </div>
                  </div>

                  {wo.scopeOfWork && (
                    <p className="mt-3 text-xs text-slate-600 line-clamp-2 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      {wo.scopeOfWork}
                    </p>
                  )}

                  {/* Commercial Terms Badges */}
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="bg-slate-50 rounded-lg p-1.5 border border-slate-100">
                      <div className="text-[10px] text-slate-400">Retention</div>
                      <div className="font-semibold text-slate-700">{wo.retentionPercent}%</div>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-1.5 border border-slate-100">
                      <div className="text-[10px] text-slate-400">TDS 194C</div>
                      <div className="font-semibold text-slate-700">{wo.tdsRatePercent}%</div>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-1.5 border border-slate-100">
                      <div className="text-[10px] text-slate-400">Mob. Advance</div>
                      <div className="font-semibold text-slate-700">
                        {formatMoney(Math.round(Number(wo.mobilizationAdvance || 0)))}
                      </div>
                    </div>
                  </div>

                  {/* Line Items Count & Lifecycle Actions */}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">{wo.itemsCount || wo.items?.length || 0}</span> BOQ Line Items Bound
                    </div>

                    <div className="flex items-center gap-1.5">
                      {wo.status === "draft" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateWoStatusMutation.mutate({ id: wo.id, status: "issued" })}
                          className="h-7 text-xs border-amber-300 text-amber-700 hover:bg-amber-50"
                        >
                          Issue to Vendor
                        </Button>
                      )}
                      {wo.status === "issued" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => updateWoStatusMutation.mutate({ id: wo.id, status: "accepted" })}
                          className="h-7 text-xs border-blue-300 text-blue-700 hover:bg-blue-50"
                        >
                          Mark Accepted
                        </Button>
                      )}
                      {wo.status === "accepted" && (
                        <Button
                          size="sm"
                          onClick={() => updateWoStatusMutation.mutate({ id: wo.id, status: "active" })}
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Activate Scope
                        </Button>
                      )}
                      {wo.status === "active" && (
                        <Badge variant="outline" className="text-emerald-700 bg-emerald-50 border-emerald-200 text-xs">
                          In Execution
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INTERIM PAYMENT CERTIFICATE (IPC) */}
      {activeTab === "ipc" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white p-4 rounded-xl border border-slate-200">
            <div>
              <Label className="text-xs font-semibold text-slate-600">Select Progressive RA Bill for IPC Sheet:</Label>
              <div className="flex items-center gap-2 mt-1">
                {raBills.length === 0 ? (
                  <span className="text-xs text-slate-500">No RA bills submitted yet</span>
                ) : (
                  raBills.map((b: any) => (
                    <button
                      key={b.id}
                      onClick={() => setSelectedRaBillId(b.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                        selectedRaBillId === b.id
                          ? "bg-slate-900 text-white shadow-sm"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {b.billNumber} ({formatMoney(Math.round(Number(b.amount || 0)))})
                    </button>
                  ))
                )}
              </div>
            </div>

            {ipc && (
              <div className="flex items-center gap-2">
                {!ipc.signoffs?.pmApproved && (
                  <Button
                    size="sm"
                    onClick={() => certifyIpcMutation.mutate({ billId: ipc.billId, action: "pm_approve" })}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> PM Approve IPC
                  </Button>
                )}
                {ipc.signoffs?.pmApproved && !ipc.signoffs?.clientCertified && (
                  <Button
                    size="sm"
                    onClick={() => certifyIpcMutation.mutate({ billId: ipc.billId, action: "client_certify" })}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Client Final Certify
                  </Button>
                )}
              </div>
            )}
          </div>

          {ipc && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
              {/* IPC Header Sheet */}
              <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b pb-4 border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-amber-600">{ipc.certificateNumber}</span>
                    <Badge variant="outline" className="bg-slate-50 font-semibold text-slate-700">
                      Progress: {ipc.workCompletionPercent}%
                    </Badge>
                  </div>
                  <h3 className="text-xl font-bold text-slate-900 mt-1">Interim Payment Certificate (Form 26 / FIDIC)</h3>
                  <p className="text-xs text-slate-500">
                    Project: {ipc.projectName} • Client: {ipc.clientName}
                  </p>
                </div>

                <div className="mt-4 md:mt-0 text-right">
                  <div className="text-xs text-slate-400">Net Certified Payable (This Bill)</div>
                  <div className="text-2xl font-black text-emerald-600">
                    {formatMoney(ipc.netCertifiedPayable?.currentNetCertifiedPayable || 0)}
                  </div>
                </div>
              </div>

              {/* IPC Contract Ledger Table */}
              <div className="grid gap-6 md:grid-cols-2">
                {/* Column 1: Progressive Work Done */}
                <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-4 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    1. Value of Work Executed (Abstract)
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Original Contract Value:</span>
                      <span className="font-semibold text-slate-800">
                        {formatMoney(ipc.contractSummary?.originalContractValue || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Approved Variations (VO):</span>
                      <span className="font-semibold text-slate-800">
                        {formatMoney(ipc.contractSummary?.approvedVariationsTotal || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 font-medium">
                      <span className="text-slate-700">Revised Contract Baseline:</span>
                      <span className="font-bold text-indigo-700">
                        {formatMoney(ipc.contractSummary?.revisedContractValue || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 text-slate-600">
                      <span>Cumulative Work Certified (To Date):</span>
                      <span className="font-bold">
                        {formatMoney(ipc.abstractProgressive?.cumulativeGrossToDate || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 text-slate-500">
                      <span>Less: Previous Certified:</span>
                      <span>
                        - {formatMoney(ipc.abstractProgressive?.previousGrossCertified || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 bg-amber-50/80 px-2 rounded font-bold text-amber-900">
                      <span>Gross Work Certified This Bill:</span>
                      <span>
                        {formatMoney(ipc.abstractProgressive?.currentGrossCertified || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Column 2: Contractual Deductions & Net */}
                <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-4 space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    2. Statutory & Contractual Deductions
                  </h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Retention Money ({ipc.deductions?.retentionRatePercent}%):</span>
                      <span className="font-semibold text-rose-600">
                        - {formatMoney(ipc.deductions?.currentRetentionWithheld || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Mobilization Advance ({ipc.deductions?.advanceRecoveryRatePercent}%):</span>
                      <span className="font-semibold text-rose-600">
                        - {formatMoney(ipc.deductions?.currentAdvanceRecovery || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">TDS Section 194C ({ipc.deductions?.tdsRatePercent}%):</span>
                      <span className="font-semibold text-rose-600">
                        - {formatMoney(ipc.deductions?.currentTdsWithheld || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">Labour Welfare Cess ({ipc.deductions?.labourCessPercent}%):</span>
                      <span className="font-semibold text-rose-600">
                        - {formatMoney(ipc.deductions?.currentLabourCessWithheld || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100 font-semibold text-slate-700">
                      <span>Total Current Bill Deductions:</span>
                      <span className="text-rose-700">
                        - {formatMoney(ipc.deductions?.totalCurrentDeductions || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 bg-emerald-50 px-2 rounded font-black text-emerald-900 text-sm">
                      <span>NET AMOUNT PAYABLE:</span>
                      <span>
                        {formatMoney(ipc.netCertifiedPayable?.currentNetCertifiedPayable || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* IPC Sign-Off Status Bar */}
              <div className="rounded-lg bg-slate-900 p-4 text-white">
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
                  Multi-Tier Payment Certification Trail
                </div>
                <div className="grid grid-cols-3 gap-3 text-center text-xs">
                  <div className="rounded bg-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400">1. Site QS Verification</div>
                    <div className="mt-1 font-semibold flex items-center justify-center gap-1">
                      {ipc.signoffs?.qsVerified ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Verified
                        </span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded bg-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400">2. Project Manager Approval</div>
                    <div className="mt-1 font-semibold flex items-center justify-center gap-1">
                      {ipc.signoffs?.pmApproved ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Approved
                        </span>
                      ) : (
                        <span className="text-amber-400">Under PM Review</span>
                      )}
                    </div>
                  </div>

                  <div className="rounded bg-slate-800 p-2.5">
                    <div className="text-[10px] text-slate-400">3. Client Certification & Release</div>
                    <div className="mt-1 font-semibold flex items-center justify-center gap-1">
                      {ipc.signoffs?.clientCertified ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Certified
                        </span>
                      ) : (
                        <span className="text-slate-400">Awaiting Client Signoff</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MEASUREMENT BOOKS -> RA BILL CONVERSION */}
      {activeTab === "mb" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">
                Verified Measurement Books (MB) &amp; RA Bill Rollup
              </h3>
              <p className="text-xs text-slate-500">
                Certify field-verified MB sheets and convert approved quantities into progressive RA Bills.
              </p>
            </div>
          </div>

          {(certifyMbMutation.isError || convertMbToRaMutation.isError) && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {(certifyMbMutation.error as any)?.message || (convertMbToRaMutation.error as any)?.message}
            </div>
          )}

          {measurementBooks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
              No Measurement Books recorded for this project yet.
            </div>
          ) : (
            <div className="space-y-3">
              {measurementBooks.map((mb: any) => (
                <div
                  key={mb.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-slate-800">
                        {mb.mbNumber || `MB-${mb.id}`}
                      </span>
                      <Badge variant="outline" className="text-[10px] uppercase">
                        {mb.status}
                      </Badge>
                      {mb.raBillId && (
                        <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">
                          Linked RA #{mb.raBillId}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Date: {mb.date ? String(mb.date).slice(0, 10) : "Recent"} • {Array.isArray(mb.items) ? `${mb.items.length} line items` : "Recorded dimensions"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {mb.status === "verified" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={certifyMbMutation.isPending}
                        onClick={() => certifyMbMutation.mutate(mb.id)}
                        className="h-8 text-xs border-indigo-300 text-indigo-700 hover:bg-indigo-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                        Certify MB
                      </Button>
                    )}
                    {(mb.status === "verified" || mb.status === "certified") && !mb.raBillId && (
                      <Button
                        size="sm"
                        disabled={convertMbToRaMutation.isPending}
                        onClick={() => convertMbToRaMutation.mutate(mb.id)}
                        className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        <Receipt className="h-3.5 w-3.5 mr-1" />
                        Convert to RA Bill
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: RETENTION MONEY REGISTER */}
      {activeTab === "retention" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800">
              Contractual & Subcontractor Retention Ledger
            </h3>
            <span className="text-xs text-slate-500">
              5% withheld against performance, maturing 12 months after practical completion.
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-auto max-h-[65vh] shadow-sm overscroll-contain">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Entity Type</th>
                  <th className="py-3 px-4">Ref Bill</th>
                  <th className="py-3 px-4 text-right">Gross Amount</th>
                  <th className="py-3 px-4 text-center">Rate</th>
                  <th className="py-3 px-4 text-right">Withheld Amount</th>
                  <th className="py-3 px-4">Withheld Date</th>
                  <th className="py-3 px-4">Maturity Date</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(retentionData?.records || []).map((ret: any) => (
                  <tr key={ret.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4 font-medium capitalize">
                      <Badge
                        variant="outline"
                        className={
                          ret.entityType === "client"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-cyan-50 text-cyan-800 border-cyan-200"
                        }
                      >
                        {ret.entityType}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-700">{ret.billNumber}</td>
                    <td className="py-3 px-4 text-right font-medium">
                      {formatMoney(Math.round(Number(ret.grossBillAmount || 0)))}
                    </td>
                    <td className="py-3 px-4 text-center text-slate-500">{ret.retentionPercent}%</td>
                    <td className="py-3 px-4 text-right font-bold text-amber-700">
                      {formatMoney(Math.round(Number(ret.retentionAmount || 0)))}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{ret.withheldDate}</td>
                    <td className="py-3 px-4 text-slate-600 font-medium">{ret.maturityDate || "Handover + 12M"}</td>
                    <td className="py-3 px-4 text-center">
                      <Badge
                        variant="outline"
                        className={
                          ret.status === "released"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : ret.status === "partially_released"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-slate-100 text-slate-700 border-slate-300"
                        }
                      >
                        {ret.status.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {ret.status !== "released" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedRetentionItem(ret);
                            setReleaseAmount(String(Number(ret.retentionAmount) - Number(ret.releasedAmount || 0)));
                            setIsReleaseModalOpen(true);
                          }}
                          className="h-7 text-xs border-amber-300 text-amber-700 hover:bg-amber-50"
                        >
                          Release
                        </Button>
                      ) : (
                        <span className="text-xs text-emerald-600 font-semibold flex items-center justify-end gap-1">
                          <CheckCircle2 className="h-3 w-3" /> Released
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: CREATE SUBCONTRACT WORK ORDER */}
      <Dialog open={isCreateWoModalOpen} onOpenChange={setIsCreateWoModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">Issue Subcontractor Work Order</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold">Trade</Label>
                <select
                  value={woForm.trade}
                  onChange={(e) => setWoForm({ ...woForm, trade: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs bg-background"
                >
                  <option value="HVAC">HVAC & Mechanical</option>
                  <option value="Carpentry">Carpentry & False Ceiling</option>
                  <option value="Electrical">Electrical & Low Voltage</option>
                  <option value="Civil">Civil, Blockwork & Plaster</option>
                  <option value="Plumbing">Plumbing & Sanitary</option>
                  <option value="Painting">Painting & Surface Coating</option>
                </select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Subcontractor / Vendor</Label>
                <select
                  value={woForm.vendorId}
                  onChange={(e) => setWoForm({ ...woForm, vendorId: e.target.value })}
                  className="mt-1 w-full rounded-md border border-slate-200 p-2 text-xs bg-background"
                >
                  <option value="">-- Optional / Direct Agency --</option>
                  {vendors.map((v: any) => (
                    <option key={v.id} value={String(v.id)}>
                      {v.name} {v.category ? `(${v.category})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold">Work Order Title</Label>
              <Input
                value={woForm.title}
                onChange={(e) => setWoForm({ ...woForm, title: e.target.value })}
                placeholder="e.g. L2 Modular Acoustic Ceiling"
                className="mt-1 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Scope of Work & Specification</Label>
              <Textarea
                rows={2}
                value={woForm.scopeOfWork}
                onChange={(e) => setWoForm({ ...woForm, scopeOfWork: e.target.value })}
                placeholder="Detailed technical specification and execution boundaries"
                className="mt-1 text-xs"
              />
            </div>

            {/* Commercial Terms */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label className="text-xs font-semibold">Retention %</Label>
                <Input
                  type="number"
                  value={woForm.retentionPercent}
                  onChange={(e) => setWoForm({ ...woForm, retentionPercent: e.target.value })}
                  className="mt-1 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Section 194C TDS %</Label>
                <Input
                  type="number"
                  value={woForm.tdsRatePercent}
                  onChange={(e) => setWoForm({ ...woForm, tdsRatePercent: e.target.value })}
                  className="mt-1 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Mobilization Advance ({getCurrencySymbol()})</Label>
                <Input
                  type="number"
                  value={woForm.mobilizationAdvance}
                  onChange={(e) => setWoForm({ ...woForm, mobilizationAdvance: e.target.value })}
                  className="mt-1 text-xs"
                />
              </div>
            </div>

            {/* Line Items Builder */}
            <div className="border-t pt-3">
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-bold text-slate-800">Work Order Line Items</Label>
                <Button size="sm" variant="outline" onClick={handleAddItem} className="h-6 text-[11px] gap-1">
                  <Plus className="h-3 w-3" /> Add Item
                </Button>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {woForm.items.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center bg-slate-50 p-2 rounded-lg border border-slate-100">
                    <Input
                      placeholder="Item Code"
                      value={item.itemCode}
                      onChange={(e) => {
                        const next = [...woForm.items];
                        next[idx].itemCode = e.target.value;
                        setWoForm({ ...woForm, items: next });
                      }}
                      className="w-20 text-xs h-8"
                    />
                    <Input
                      placeholder="Description"
                      value={item.description}
                      onChange={(e) => {
                        const next = [...woForm.items];
                        next[idx].description = e.target.value;
                        setWoForm({ ...woForm, items: next });
                      }}
                      className="flex-1 text-xs h-8"
                    />
                    <Input
                      type="number"
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={(e) => {
                        const next = [...woForm.items];
                        next[idx].quantity = e.target.value;
                        setWoForm({ ...woForm, items: next });
                      }}
                      className="w-16 text-xs h-8"
                    />
                    <Input
                      placeholder="Unit"
                      value={item.unit}
                      onChange={(e) => {
                        const next = [...woForm.items];
                        next[idx].unit = e.target.value;
                        setWoForm({ ...woForm, items: next });
                      }}
                      className="w-14 text-xs h-8"
                    />
                    <Input
                      type="number"
                      placeholder="Rate"
                      value={item.unitRate}
                      onChange={(e) => {
                        const next = [...woForm.items];
                        next[idx].unitRate = e.target.value;
                        setWoForm({ ...woForm, items: next });
                      }}
                      className="w-20 text-xs h-8"
                    />
                    <div className="text-[11px] font-bold text-slate-800 w-20 text-right">
                      {formatMoney(Number(item.quantity || 0) * Number(item.unitRate || 0))}
                    </div>
                    {woForm.items.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-rose-600 hover:bg-rose-50 shrink-0"
                        onClick={() =>
                          setWoForm({
                            ...woForm,
                            items: woForm.items.filter((_, i) => i !== idx),
                          })
                        }
                        title="Remove line item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsCreateWoModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() =>
                createWoMutation.mutate({
                  ...woForm,
                  projectId,
                  vendorId: woForm.vendorId ? Number(woForm.vendorId) : undefined,
                })
              }
              disabled={!woForm.title.trim() || createWoMutation.isPending}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
            >
              {createWoMutation.isPending ? "Generating..." : "Generate & Issue WO"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: RELEASE RETENTION */}
      <Dialog open={isReleaseModalOpen} onOpenChange={setIsReleaseModalOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Release Retention Money</DialogTitle>
          </DialogHeader>

          {selectedRetentionItem && (
            <div className="space-y-3 py-2 text-xs">
              <div className="rounded-lg bg-amber-50 p-3 border border-amber-200">
                <div className="text-xs text-amber-800 font-medium">Ref Bill: {selectedRetentionItem.billNumber}</div>
                <div className="text-lg font-bold text-amber-950 mt-1">
                  Total Withheld: {formatMoney(selectedRetentionItem.retentionAmount)}
                </div>
              </div>

              <div>
                <Label className="text-xs font-semibold">Release Amount ({getCurrencySymbol()})</Label>
                <Input
                  type="number"
                  value={releaseAmount}
                  onChange={(e) => setReleaseAmount(e.target.value)}
                  className="mt-1 text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Payment / UTR Reference</Label>
                <Input
                  value={releaseRef}
                  onChange={(e) => setReleaseRef(e.target.value)}
                  placeholder="e.g. CMS-RET-UTR-998877"
                  className="mt-1 text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsReleaseModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() =>
                releaseRetentionMutation.mutate({
                  id: selectedRetentionItem.id,
                  releaseAmount,
                  releaseReference: releaseRef,
                })
              }
              disabled={!releaseAmount || releaseRetentionMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {releaseRetentionMutation.isPending ? "Processing..." : "Confirm Release"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
