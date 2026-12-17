import { useState, useEffect } from "react";
import { consumePendingMobileAction, MOBILE_ACTION_EVENT } from "@/lib/mobile-actions";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { PwaActionRequiredList, PwaActionItem } from "../PwaActionRequiredList";
import { PwaInsightEngine, PwaInsight } from "../PwaInsightEngine";
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import {
  HardHat,
  Ruler,
  FileCheck2,
  Receipt,
  CheckCircle2,
  Clock,
  RotateCw,
  Plus,
  X,
  BookOpen,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

interface MbItem {
  description: string;
  locationTag: string;
  nos: number;
  length: number;
  breadth: number;
  depth: number;
  unit: string;
  isDeduction: boolean;
}

interface SubcontractorPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const UNITS = ["Rft", "Sqft", "Sqm", "Rm", "Cum", "Nos", "Kg", "MT", "LS"];

const MB_STATUS_CONFIG: Record<
  string,
  { label: string; className: string }
> = {
  draft: { label: "Draft", className: "bg-slate-200 text-slate-700" },
  submitted: { label: "Submitted", className: "bg-yellow-100 text-yellow-800" },
  verified: { label: "Verified", className: "bg-emerald-100 text-emerald-800" },
  certified: { label: "Certified", className: "bg-blue-100 text-blue-800" },
};

const DEFAULT_MB_ITEM: MbItem = {
  description: "",
  locationTag: "",
  nos: 1,
  length: 1,
  breadth: 1,
  depth: 1,
  unit: "Rft",
  isDeduction: false,
};

// ─── Component ────────────────────────────────────────────────────────────────

export function SubcontractorPwaView({
  user,
  activeProject,
  onOpenProjectSheet,
}: SubcontractorPwaViewProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const projectId = activeProject?.id as number | undefined;

  // ── MB Sheet State ──────────────────────────────────────────────────────────
  const [mbSheetOpen, setMbSheetOpen] = useState(false);

  useEffect(() => {
    if (consumePendingMobileAction(["subcontractor_mb"])) {
      setMbSheetOpen(true);
    }
    const onEvent = (ev: Event) => {
      if ((ev as CustomEvent)?.detail?.action === "subcontractor_mb") {
        try {
          sessionStorage.removeItem("kanak_pending_mobile_action");
        } catch {}
        setMbSheetOpen(true);
      }
    };
    window.addEventListener(MOBILE_ACTION_EVENT, onEvent);
    return () => window.removeEventListener(MOBILE_ACTION_EVENT, onEvent);
  }, []);
  const [selectedWorkPkg, setSelectedWorkPkg] = useState<any>(null);
  const [mbDate, setMbDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [mbItems, setMbItems] = useState<MbItem[]>([{ ...DEFAULT_MB_ITEM }]);
  const [submitting, setSubmitting] = useState(false);

  // ── Fetch Subcontractor Portal Data ────────────────────────────────────────
  const {
    data: portalData,
    isLoading: loadingPortal,
    refetch: refetchPortal,
  } = useQuery({
    queryKey: ["subcontractor-portal", projectId],
    queryFn: async () => {
      const res = await fetch(
        `/api/field/subcontractor-portal?projectId=${projectId}`
      );
      return parseJsonResponseSafely(res);
    },
    enabled: Boolean(projectId),
  });

  // ── Detail / Inspection / Billing Action Sheets ────────────────────────────
  const [selectedClaim, setSelectedClaim] = useState<any>(null);
  const [inspectionOpen, setInspectionOpen] = useState(false);
  const [inspectionWorkItem, setInspectionWorkItem] = useState("");
  const [inspectionLocation, setInspectionLocation] = useState("");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [requestingInspection, setRequestingInspection] = useState(false);
  const [consolidatingBill, setConsolidatingBill] = useState(false);

  // ── Fetch Measurement Books for this project ────────────────────────────────
  const { data: mbData, refetch: refetchMbs } = useQuery({
    queryKey: ["measurement-books", projectId],
    queryFn: async () => {
      const res = await fetch(
        `/api/measurement-books?projectId=${projectId}`
      );
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!projectId,
  });

  const handleRequestInspection = async () => {
    const workItem = (inspectionWorkItem || workPackages[0]?.title || "Pre-Pour / QA Site Inspection").trim();
    const location = (inspectionLocation || "Active Work Front").trim();
    setRequestingInspection(true);
    try {
      const res = await fetch("/api/field/subcontractor-measurement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          taskId: workPackages[0]?.id ?? null,
          workItem: `[QA Inspection Request] ${workItem}`,
          quantity: 1,
          unit: "Lot",
          location,
          notes: inspectionNotes.trim() || "Contractor ready for QA Engineer & Site Engineer inspection.",
        }),
      });
      const data = await parseJsonResponseSafely(res);
      toast({
        title: "Inspection Request Logged",
        description: `Reference ${data.claimNumber || "logged"} sent to Site & QA Engineers.`,
      });
      setInspectionOpen(false);
      setInspectionWorkItem("");
      setInspectionLocation("");
      setInspectionNotes("");
      refetchPortal();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Inspection Request Failed", description: formatFriendlyErrorMessage(err, "Failed to log inspection request.") });
    } finally {
      setRequestingInspection(false);
    }
  };

  const handlePrepareTradeRaBill = async () => {
    setConsolidatingBill(true);
    try {
      const draftMbs = measurementBooks.filter((m: any) => m.status === "draft");
      if (draftMbs.length > 0) {
        const mb = draftMbs[0];
        const res = await fetch(`/api/measurement-books/${mb.id}/submit`, { method: "POST" });
        await parseJsonResponseSafely(res);
        toast({ title: "Submitted for Verification", description: `${mb.mbNumber || `MB-${mb.id}`} submitted to Site Engineer.` });
        refetchMbs();
        refetchPortal();
        return;
      }

      const firstVerified = verifiedClaims[0];
      const res = await fetch("/api/field/subcontractor-measurement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          taskId: firstVerified?.taskId ?? workPackages[0]?.id ?? null,
          workItem: `[Trade RA Consolidation] ${verifiedClaims.length} Verified Claims`,
          quantity: verifiedClaims.reduce((s: number, c: any) => s + Number(c.quantity || 0), 0) || 1,
          unit: firstVerified?.unit || "Lot",
          location: firstVerified?.location || "All Verified Packages",
          notes: `Consolidated verified claim IDs: ${verifiedClaims.map((c: any) => c.claimNumber || c.id).join(", ")}`,
        }),
      });
      const created = await parseJsonResponseSafely(res);
      toast({
        title: "Trade RA Consolidation Logged",
        description: `Consolidation claim ${created.claimNumber || ""} queued for PM & Finance RA billing.`,
      });
      refetchPortal();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Consolidation Failed", description: formatFriendlyErrorMessage(err, "Failed to log Trade RA Bill consolidation.") });
    } finally {
      setConsolidatingBill(false);
    }
  };

  const measurementBooks: any[] = Array.isArray(mbData)
    ? mbData
    : (mbData?.measurementBooks ?? []);

  // ── Derived Portal Data ─────────────────────────────────────────────────────
  const workPackages = Array.isArray(portalData?.workPackages)
    ? portalData.workPackages
    : [];
  const claims = Array.isArray(portalData?.claims) ? portalData.claims : [];
  const bills = Array.isArray(portalData?.bills) ? portalData.bills : [];

  const pendingClaims = claims.filter(
    (c: any) =>
      c.status === "pending" ||
      c.status === "submitted" ||
      c.status === "pending_verification"
  );
  const verifiedClaims = claims.filter((c: any) => c.status === "verified");

  // ── MB Row Helpers ──────────────────────────────────────────────────────────
  const calcQty = (item: MbItem): number =>
    +(item.nos * item.length * item.breadth * item.depth).toFixed(3);

  const updateMbItem = (index: number, patch: Partial<MbItem>) => {
    setMbItems((prev) =>
      prev.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  };

  const addMbRow = () =>
    setMbItems((prev) => [...prev, { ...DEFAULT_MB_ITEM }]);

  const removeMbRow = (index: number) =>
    setMbItems((prev) => prev.filter((_, i) => i !== index));

  // ── Open MB Sheet for a work package ────────────────────────────────────────
  const openMbSheet = (pkg: any) => {
    setSelectedWorkPkg(pkg);
    setMbItems([{ ...DEFAULT_MB_ITEM }]);
    setMbDate(new Date().toISOString().split("T")[0]);
    setMbSheetOpen(true);
  };

  // ── Submit MB ───────────────────────────────────────────────────────────────
  const submitMb = async () => {
    if (!mbItems.some((r) => r.description.trim())) {
      toast({
        variant: "destructive",
        title: "Validation Error",
        description: "At least one measurement row must have a description.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        projectId,
        taskId: selectedWorkPkg?.id ?? null,
        date: mbDate,
        items: mbItems.map((item) => ({
          ...item,
          calculatedQty: calcQty(item),
        })),
      };

      const res = await fetch("/api/measurement-books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await parseJsonResponseSafely(res);

      if (data?.id) {
        const submitRes = await fetch(`/api/measurement-books/${data.id}/submit`, {
          method: "POST",
        });
        await parseJsonResponseSafely(submitRes);
      }

      toast({
        title: "✅ MB Submitted for Verification",
        description: `Measurement Book ${data.mbNumber ?? ""} submitted. Awaiting Site Engineer review.`,
      });

      setMbSheetOpen(false);
      setMbItems([{ ...DEFAULT_MB_ITEM }]);
      refetchPortal();
      refetchMbs();
      void invalidateWorkflowQueries(queryClient, activeProject?.id);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Submission Failed",
        description: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // ── KPI Items ───────────────────────────────────────────────────────────────
  const kpiItems: PwaKpiItem[] = [
    {
      id: "packages",
      title: "Assigned Packages",
      value: `${workPackages.length} Trades`,
      sub: "Active Work Scope",
      badge: "In Progress",
      variant: "info",
      icon: HardHat,
    },
    {
      id: "claims-pending",
      title: "MBs In Review",
      value: `${pendingClaims.length}`,
      sub: "Awaiting Engineer Sign-off",
      badge: pendingClaims.length > 0 ? "Reviewing" : "Cleared",
      variant: pendingClaims.length > 0 ? "warning" : "success",
      icon: Clock,
    },
    {
      id: "verified",
      title: "Verified MBs",
      value: `${verifiedClaims.length}`,
      sub: "Certified for RA Billing",
      badge: "Approved",
      variant: "success",
      icon: CheckCircle2,
    },
    {
      id: "ra-bills",
      title: "Certified RA Bills",
      value: `${bills.length} Bills`,
      sub: "Trade Invoices Logged",
      badge: "Partner Net",
      variant: "default",
      icon: Receipt,
    },
  ];

  // ── Action Items ────────────────────────────────────────────────────────────
  const actionItems: PwaActionItem[] = pendingClaims.map((c: any) => ({
    id: `claim-${c.id}`,
    title: `Measurement Book #${c.claimNumber || c.id} In Verification`,
    category: "Joint Measurement",
    description: `${c.workItem || "Work item"} • Location: ${c.location || "Site"}`,
    urgency: "warning",
    timeAgo: "Recent",
    actionLabel: "View",
    onAction: () => setSelectedClaim(c),
  }));

  // ── Insights ────────────────────────────────────────────────────────────────
  const insights: PwaInsight[] = [];

  if (verifiedClaims.length > 0) {
    insights.push({
      id: "insight-bill-cycle",
      title: "Ready for Fortnightly RA Billing",
      category: "Cost",
      severity: "success",
      what: `${verifiedClaims.length} measurement books verified by the Site Engineer.`,
      why: "Verified items can be consolidated into your trade RA bill for PM sign-off.",
      actionText: consolidatingBill ? "Submitting..." : "Prepare Trade RA Bill",
      actionIcon: <Receipt className="w-3.5 h-3.5" />,
      dataSource: "subcontractor_claims",
      onExecuteAction: handlePrepareTradeRaBill,
    });
  }

  insights.push({
    id: "insight-mb-entry",
    title: "Submit Measurement Book",
    category: "Progress",
    severity: "info",
    what: "Record measured quantities with L×B×D dimensions for engineer sign-off.",
    why: "Uninspected MEP installations will delay slab casting authorization.",
    actionText: "Open MB Entry",
    actionIcon: <BookOpen className="w-3.5 h-3.5" />,
    dataSource: "work_packages",
    onExecuteAction: () => {
      if (workPackages[0]) openMbSheet(workPackages[0]);
      else setMbSheetOpen(true);
    },
  });

  // ─── Render ─────────────────────────────────────────────────────────────────
  if (!projectId) {
    return (
      <div className="p-5 rounded-2xl border border-dashed border-amber-300/70 bg-amber-50/40 dark:bg-amber-950/20 text-center space-y-2.5">
        <p className="text-sm font-bold text-foreground">No Project Assigned Yet</p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          No work sites are linked to your Contractor account yet. Ask your Project Manager or Administrator to assign your trade package.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* ── 1. Trade Partner Context Banner ── */}
      <Card className="rounded-2xl border-slate-800 bg-gradient-to-r from-slate-900 via-slate-800 to-orange-950 text-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-orange-300">
              Assigned Site
            </span>
            <h3 className="text-base font-bold text-white mt-0.5 truncate">
              {activeProject.name}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5 truncate">
              {user?.name || "Contractor"} •{" "}
              <span className="text-emerald-400 font-semibold">
                {verifiedClaims.length} Verified Claims
              </span>
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setInspectionOpen(true)}
            className="h-8 text-xs font-semibold rounded-xl bg-white/10 border-orange-400/40 text-white hover:bg-white/20 shrink-0"
          >
            Request Inspection
          </Button>
        </div>
      </Card>

      {/* ── 2. KPI Grid ── */}
      <PwaKpiGrid items={kpiItems} columns={2} />

      <PwaActionRequiredList
        title="Pending Verification & Claims"
        items={actionItems.slice(0, 3)}
        emptyMessage="No pending measurement claims right now."
      />

      {/* ── 3. Top Assigned Work Packages ── */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <HardHat className="w-3.5 h-3.5 text-orange-500" />
            Assigned Work ({workPackages.length})
          </h4>
        </div>

        {workPackages.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed text-center bg-card/40">
            <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1 opacity-70" />
            <p className="text-xs font-semibold text-foreground">No Pending Work</p>
          </div>
        ) : (
          <div className="space-y-2">
            {workPackages.slice(0, 3).map((pkg: any) => {
              const progress = pkg.progress ?? 0;

              // Filter MBs for this work package
              const pkgMbs = measurementBooks.filter(
                (mb: any) =>
                  mb.taskId === pkg.id ||
                  (mb.items ?? []).some((it: any) => it.taskId === pkg.id)
              );

              return (
                <div key={pkg.id} className="space-y-1">
                  <Card
                    onClick={() => openMbSheet(pkg)}
                    className="rounded-xl border border-border/80 bg-card hover:border-orange-400 active:scale-[0.99] transition-all shadow-2xs cursor-pointer"
                  >
                    <CardContent className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-xs text-foreground truncate block">
                            {pkg.title}
                          </span>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Scope: {pkg.totalScope || "—"} • Status:{" "}
                            <span className="capitalize text-orange-600 font-semibold">
                              {pkg.status || "In Progress"}
                            </span>
                          </p>
                        </div>
                        <span className="text-xs font-mono font-bold text-orange-600 shrink-0">
                          {progress}%
                        </span>
                      </div>

                      <div className="space-y-1">
                        <Progress value={progress} className="h-1.5" />
                        <div className="flex justify-between text-[10px] text-muted-foreground">
                          <span>Tap to enter Measurement Book</span>
                          <span>{pkgMbs.filter((m: any) => m.status === "verified" || m.status === "certified").length} verified MBs</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* MB Status Badges for this package */}
                  {pkgMbs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pl-1">
                      {pkgMbs.map((mb: any) => {
                        const cfg =
                          MB_STATUS_CONFIG[mb.status] ?? MB_STATUS_CONFIG.draft;
                        return (
                          <span
                            key={mb.id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${cfg.className}`}
                          >
                            <BookOpen className="w-2.5 h-2.5" />
                            {mb.mbNumber ?? `MB-${mb.id}`} · {cfg.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── 7. Measurement Book Entry Sheet ── */}
      <Sheet open={mbSheetOpen} onOpenChange={setMbSheetOpen}>
        <SheetContent
          side="bottom"
          className="h-[92dvh] rounded-t-2xl flex flex-col p-0 overflow-hidden"
        >
          {/* Sheet Header */}
          <SheetHeader className="px-4 pt-4 pb-2 border-b shrink-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <SheetTitle className="text-sm font-bold leading-tight truncate">
                  {selectedWorkPkg?.title || "Measurement Book Entry"}
                </SheetTitle>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Record measured quantities with L × B × D dimensions
                </p>
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground block mb-1">
                  MB Date
                </label>
                <Input
                  type="date"
                  value={mbDate}
                  onChange={(e) => setMbDate(e.target.value)}
                  className="h-7 text-xs w-36"
                />
              </div>
            </div>
          </SheetHeader>

          {/* Sheet Body — scrollable measurement table */}
          <div className="flex-1 overflow-auto px-3 py-2 space-y-2">
            <div className="min-w-[680px] space-y-2">
            {/* Column Headers */}
            <div className="grid grid-cols-[1fr_80px_52px_52px_52px_52px_60px_32px_60px_28px] gap-1 px-1">
              {["Description", "Location", "Nos", "L", "B", "D", "Unit", "Ded?", "Calc Qty", ""].map(
                (h, i) => (
                  <span
                    key={i}
                    className="text-[9px] font-bold uppercase text-muted-foreground leading-tight"
                  >
                    {h}
                  </span>
                )
              )}
            </div>

            {/* Measurement Rows */}
            {mbItems.map((item, idx) => (
              <div
                key={idx}
                className={`grid grid-cols-[1fr_80px_52px_52px_52px_52px_60px_32px_60px_28px] gap-1 items-center rounded-lg p-1.5 border ${
                  item.isDeduction
                    ? "border-red-200 bg-red-50/40"
                    : "border-border/60 bg-card/40"
                }`}
              >
                {/* Description */}
                <Input
                  value={item.description}
                  onChange={(e) =>
                    updateMbItem(idx, { description: e.target.value })
                  }
                  placeholder="Description"
                  className="h-7 text-[11px] px-1.5"
                />

                {/* Location Tag */}
                <Input
                  value={item.locationTag}
                  onChange={(e) =>
                    updateMbItem(idx, { locationTag: e.target.value })
                  }
                  placeholder="Grid/Floor"
                  className="h-7 text-[11px] px-1.5"
                />

                {/* Nos */}
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={item.nos}
                  onChange={(e) =>
                    updateMbItem(idx, { nos: parseFloat(e.target.value) || 0 })
                  }
                  className="h-7 text-[11px] px-1.5 font-mono"
                />

                {/* Length */}
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={item.length}
                  onChange={(e) =>
                    updateMbItem(idx, { length: parseFloat(e.target.value) || 0 })
                  }
                  className="h-7 text-[11px] px-1.5 font-mono"
                />

                {/* Breadth */}
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={item.breadth}
                  onChange={(e) =>
                    updateMbItem(idx, { breadth: parseFloat(e.target.value) || 0 })
                  }
                  className="h-7 text-[11px] px-1.5 font-mono"
                />

                {/* Depth */}
                <Input
                  type="number"
                  min={0}
                  step="any"
                  value={item.depth}
                  onChange={(e) =>
                    updateMbItem(idx, { depth: parseFloat(e.target.value) || 0 })
                  }
                  className="h-7 text-[11px] px-1.5 font-mono"
                />

                {/* Unit */}
                <Select
                  value={item.unit}
                  onValueChange={(val) => updateMbItem(idx, { unit: val })}
                >
                  <SelectTrigger className="h-7 text-[11px] px-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u} value={u} className="text-xs">
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Deduction toggle */}
                <button
                  type="button"
                  onClick={() =>
                    updateMbItem(idx, { isDeduction: !item.isDeduction })
                  }
                  className={`h-7 w-7 rounded text-[9px] font-bold border transition-colors ${
                    item.isDeduction
                      ? "bg-red-500 text-white border-red-600"
                      : "bg-muted text-muted-foreground border-border"
                  }`}
                  title="Toggle deduction"
                >
                  D
                </button>

                {/* Calculated Qty */}
                <span className="text-[11px] font-mono font-bold text-orange-700 text-right pr-1 leading-tight">
                  {calcQty(item).toFixed(2)}
                </span>

                {/* Remove Row */}
                <button
                  type="button"
                  onClick={() => removeMbRow(idx)}
                  disabled={mbItems.length === 1}
                  className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-red-500 hover:bg-red-50 disabled:opacity-30 transition-colors"
                  title="Remove row"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            {/* Add Row Button */}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={addMbRow}
              className="w-full h-8 text-xs rounded-lg border-dashed gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Measurement Row
            </Button>

            {/* Total */}
            <div className="flex items-center justify-between px-1 py-1 rounded-lg bg-orange-50 border border-orange-200">
              <span className="text-[11px] font-semibold text-orange-800">
                Total Calculated Qty
              </span>
              <span className="text-sm font-bold font-mono text-orange-700">
                {mbItems
                  .filter((r) => !r.isDeduction)
                  .reduce((sum, r) => sum + calcQty(r), 0)
                  .toFixed(3)}{" "}
                <span className="text-[10px] font-normal text-orange-500">
                  (net of deductions:{" "}
                  {mbItems
                    .reduce(
                      (sum, r) =>
                        sum + (r.isDeduction ? -calcQty(r) : calcQty(r)),
                      0
                    )
                    .toFixed(3)}
                  )
                </span>
              </span>
            </div>
          </div>

          {/* Sheet Footer */}
          <SheetFooter className="px-4 py-3 border-t shrink-0 flex flex-row gap-2">
            <Button
              variant="outline"
              className="flex-1 h-10 text-xs rounded-xl"
              onClick={() => setMbSheetOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 h-10 text-xs font-bold rounded-xl bg-orange-600 hover:bg-orange-700 text-white gap-1.5"
              onClick={submitMb}
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <RotateCw className="w-3.5 h-3.5 animate-spin" />
                  Submitting…
                </>
              ) : (
                <>
                  <BookOpen className="w-3.5 h-3.5" />
                  Submit Measurement Book
                </>
              )}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── 8. Claim Detail Sheet ── */}
      <Sheet open={!!selectedClaim} onOpenChange={(open) => !open && setSelectedClaim(null)}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[80dvh]">
          <SheetHeader className="text-left pb-3 border-b">
            <SheetTitle className="text-base font-bold">
              Claim #{selectedClaim?.claimNumber || selectedClaim?.id}
            </SheetTitle>
          </SheetHeader>
          {selectedClaim && (
            <div className="space-y-3 py-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-muted/40 border">
                  <span className="text-[10px] text-muted-foreground block">Work Item</span>
                  <span className="font-semibold text-foreground">{selectedClaim.workItem || "Trade Scope"}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/40 border">
                  <span className="text-[10px] text-muted-foreground block">Status</span>
                  <Badge variant="outline" className="mt-0.5 capitalize">{selectedClaim.status}</Badge>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/40 border">
                  <span className="text-[10px] text-muted-foreground block">Measured Qty</span>
                  <span className="font-bold font-mono text-foreground">{selectedClaim.quantity} {selectedClaim.unit || "Units"}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/40 border">
                  <span className="text-[10px] text-muted-foreground block">Location</span>
                  <span className="font-semibold text-foreground">{selectedClaim.location || "Site"}</span>
                </div>
              </div>
              {selectedClaim.notes && (
                <div className="p-2.5 rounded-lg bg-muted/30 border">
                  <span className="text-[10px] text-muted-foreground block mb-0.5">Engineer / Subcontractor Notes</span>
                  <p className="text-foreground">{selectedClaim.notes}</p>
                </div>
              )}
            </div>
          )}
          <SheetFooter>
            <Button variant="outline" className="w-full" onClick={() => setSelectedClaim(null)}>
              Close
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* ── 9. Request Inspection Sheet ── */}
      <Sheet open={inspectionOpen} onOpenChange={setInspectionOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[82dvh]">
          <SheetHeader className="text-left pb-3 border-b">
            <SheetTitle className="text-base font-bold">Request Pre-Pour / QA Inspection</SheetTitle>
          </SheetHeader>
          <div className="space-y-3 py-4">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">Work Package / Element</label>
              <Input
                value={inspectionWorkItem}
                onChange={(e) => setInspectionWorkItem(e.target.value)}
                placeholder="e.g., Slab Reinforcement Level 3"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">Grid / Floor Location</label>
              <Input
                value={inspectionLocation}
                onChange={(e) => setInspectionLocation(e.target.value)}
                placeholder="e.g., Tower B, Grid A4-C7"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">Readiness Notes</label>
              <Input
                value={inspectionNotes}
                onChange={(e) => setInspectionNotes(e.target.value)}
                placeholder="Checklist items verified, ready for QA witness point"
                className="h-9 text-xs"
              />
            </div>
          </div>
          <SheetFooter className="flex flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setInspectionOpen(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1 bg-primary text-primary-foreground"
              disabled={requestingInspection}
              onClick={handleRequestInspection}
            >
              {requestingInspection ? "Sending..." : "Submit Request"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
