import { useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  parseJsonResponseSafely,
  formatFriendlyErrorMessage,
  downloadAuthenticated,
} from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { RichTextViewer } from "@/components/mobile/RichTextViewer";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import {
  ArrowUpRight,
  Building2,
  Check,
  Download,
  HardHat,
  Package,
  AlertTriangle,
  Wrench,
  ClipboardList,
  Calendar,
  X,
} from "lucide-react";

export type MobileApprovalItemType =
  | "material_request"
  | "purchase_order"
  | "ra_bill"
  | "expense"
  | "dpr"
  | "variation_order"
  | "measurement_book"
  | "task_review";

export interface MobileApprovalItem {
  id: number;
  type: MobileApprovalItemType;
  title: string;
  referenceNumber: string;
  projectId?: number | null;
  projectName?: string;
  requesterOrVendor: string;
  amountOrQuantity: string;
  status: string;
  details?: string;
  photos?: string[];
  createdAt?: string;
  pdfUrl?: string;
  category?: string;
  revisionNotes?: string | null;
  rawMeta?: Record<string, any> | null;
  lineItems?: any[];
  taskData?: Record<string, any> | null;
}

export function getProjectDeepLinkForItem(item: Pick<MobileApprovalItem, "type" | "projectId">): string | null {
  if (!item.projectId) return null;
  switch (item.type) {
    case "dpr":
      return `/projects/${item.projectId}?tab=dpr`;
    case "task_review":
      return `/projects/${item.projectId}?tab=tasks`;
    case "variation_order":
      return `/projects/${item.projectId}?tab=variations`;
    case "expense":
    case "ra_bill":
    case "measurement_book":
      return `/projects/${item.projectId}?tab=budget`;
    default:
      return `/projects/${item.projectId}`;
  }
}

export async function executeMobileApprovalAction(
  item: MobileApprovalItem,
  action: "approve" | "reject",
  customNote?: string,
): Promise<void> {
  const reasonText =
    (customNote || "").trim() ||
    (item.type === "dpr" || item.type === "task_review" || item.type === "ra_bill"
      ? "Revision requested via mobile app"
      : "Rejected via mobile app");

  if (item.type === "material_request") {
    const res = await fetch(`/api/material-requests/${item.id}/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        reason: action === "reject" ? reasonText : undefined,
        notes: action === "approve" ? "Approved via mobile app" : reasonText,
      }),
    });
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "dpr") {
    const endpoint = action === "approve" ? `/api/dpr/${item.id}/approve` : `/api/dpr/${item.id}/request-revision`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(action === "reject" ? { notes: reasonText } : {}),
    });
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "task_review") {
    const currentDesc = String(item.taskData?.description || item.details || "").trim();
    const measuredQty = item.taskData?.measuredQty;
    const nextDesc =
      action === "reject"
        ? [currentDesc, `[PM Review Note: ${reasonText}]`].filter(Boolean).join("\n")
        : currentDesc;
    const res = await fetch(`/api/tasks/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        projectId: item.projectId,
        status: action === "approve" ? "completed" : "in_progress",
        progress: action === "approve" ? 100 : Math.min(90, Number(item.taskData?.progress ?? 75)),
        ...(nextDesc ? { description: nextDesc } : {}),
        ...(measuredQty ? { measuredQty } : {}),
      }),
    });
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "purchase_order") {
    const res =
      action === "approve"
        ? await fetch(
            String(item.status || "").toLowerCase() === "draft"
              ? `/api/purchase-orders/${item.id}/issue`
              : `/api/purchase-orders/${item.id}/acknowledge`,
            { method: "POST", credentials: "include" }
          )
        : await fetch(`/api/purchase-orders/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ status: "cancelled", notes: reasonText }),
          });
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "expense") {
    const res = await fetch(
      action === "approve" ? `/api/expenses/${item.id}/approve` : `/api/expenses/${item.id}/reject`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          rejectionReason: action === "reject" ? reasonText : undefined,
        }),
      }
    );
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "ra_bill") {
    const res = await fetch(
      `/api/ra-bills/${item.id}/${action === "approve" ? "approve" : "request-revision"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ remarks: action === "approve" ? "Approved via mobile" : reasonText }),
      }
    );
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "variation_order") {
    const isPmApproved = String(item.status || "").toLowerCase() === "pm_approved";
    const endpoint =
      action === "approve"
        ? `/api/variation-orders/${item.id}/${isPmApproved ? "client-approve" : "pm-approve"}`
        : `/api/variation-orders/${item.id}/reject`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(action === "reject" ? { rejectionReason: reasonText } : {}),
    });
    await parseJsonResponseSafely(res);
    return;
  }

  if (item.type === "measurement_book") {
    if (action === "reject") {
      throw new Error("Measurement Books are verified/certified or edited inside Project Billing.");
    }
    const isVerified = String(item.status || "").toLowerCase() === "verified";
    const endpoint = `/api/measurement-books/${item.id}/${isVerified ? "certify" : "verify"}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({}),
    });
    await parseJsonResponseSafely(res);
  }
}

export function mapApprovalsSummaryToItems(
  summary: any,
  opts: {
    projectLabel?: string;
    formatMoney?: (n: number) => string;
  } = {},
): MobileApprovalItem[] {
  const projectLabel = opts.projectLabel || "Project";
  const fmtMoney =
    opts.formatMoney ||
    ((n: number) =>
      new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n));

  const items: MobileApprovalItem[] = [];
  const dprs = Array.isArray(summary?.dprs) ? summary.dprs : [];
  const materialRequests = Array.isArray(summary?.materialRequests) ? summary.materialRequests : [];
  const expenses = Array.isArray(summary?.expenses) ? summary.expenses : [];
  const raBills = Array.isArray(summary?.raBills) ? summary.raBills : [];
  const variationOrders = Array.isArray(summary?.variationOrders) ? summary.variationOrders : [];
  const measurementBooks = Array.isArray(summary?.measurementBooks) ? summary.measurementBooks : [];
  const tasksAwaitingReview = Array.isArray(summary?.tasksAwaitingReview) ? summary.tasksAwaitingReview : [];

  dprs.forEach((dpr: any) => {
    const meta = dpr.meta || {};
    items.push({
      id: dpr.id,
      type: "dpr",
      title: dpr.title || "Daily Progress Report",
      referenceNumber: `DPR-${String(dpr.id).padStart(4, "0")}`,
      projectId: dpr.projectId ?? null,
      projectName: dpr.projectName || `${projectLabel} Site`,
      requesterOrVendor: `Submitted by ${dpr.submittedBy || "Site Engineer"}`,
      amountOrQuantity: `${dpr.totalLabour || dpr.laborHeadcount || 0} Workers`,
      status: dpr.status || "submitted",
      details: meta.workExecuted || dpr.workDoneSummary || undefined,
      photos: Array.isArray(meta.photos) ? meta.photos : undefined,
      createdAt: dpr.date,
      pdfUrl: dpr.pdfUrl || `/api/reports/dpr/${dpr.id}/pdf`,
      revisionNotes: dpr.revisionNotes || meta.revisionNotes || null,
      rawMeta: meta,
    });
  });

  tasksAwaitingReview.forEach((t: any) => {
    items.push({
      id: t.id,
      type: "task_review",
      title: t.title || `Task #${t.id}`,
      referenceNumber: `TASK-${String(t.id).padStart(4, "0")}`,
      projectId: t.projectId ?? null,
      projectName: t.projectName || projectLabel,
      requesterOrVendor: `${t.submittedBy || "Site Engineer"} · Review Sign-Off`,
      amountOrQuantity: `${Number(t.progress ?? 0)}% Done`,
      status: t.status || "review",
      details: t.description || undefined,
      createdAt: t.date || t.endDate,
      rawMeta: {
        priority: t.priority,
        measuredQty: t.measuredQty,
        startDate: t.startDate,
        endDate: t.endDate,
      },
      taskData: t,
    });
  });

  materialRequests.forEach((mr: any) => {
    items.push({
      id: mr.id,
      type: "material_request",
      title: mr.title || mr.materialName || "Material Requisition",
      referenceNumber: `MR-${String(mr.id).padStart(4, "0")}`,
      projectId: mr.projectId ?? null,
      projectName: mr.projectName || "Site Warehouse",
      requesterOrVendor: `Req by ${mr.submittedBy || mr.createdByName || "Site Team"}`,
      amountOrQuantity: `${mr.itemsCount || mr.quantity || 1} items`,
      status: mr.status || "pending",
      details: mr.notes || undefined,
      createdAt: mr.date,
      lineItems: Array.isArray(mr.items) ? mr.items : undefined,
      rawMeta: {
        urgency: mr.urgency,
        requiredDate: mr.requiredDate,
      },
    });
  });

  expenses.forEach((exp: any) => {
    items.push({
      id: exp.id,
      type: "expense",
      title: exp.title || exp.description || `Voucher #${exp.id}`,
      referenceNumber: exp.referenceNumber || `EXP-${String(exp.id).padStart(4, "0")}`,
      projectId: exp.projectId ?? null,
      projectName: exp.projectName || "Site Float",
      requesterOrVendor: exp.submittedBy || "Site In-Charge",
      amountOrQuantity: fmtMoney(Number(exp.amount || 0)),
      status: exp.status || "submitted",
      details: exp.notes || undefined,
      photos: exp.receiptUrl ? [exp.receiptUrl] : undefined,
      createdAt: exp.date,
      category: exp.category,
    });
  });

  raBills.forEach((bill: any) => {
    items.push({
      id: bill.id,
      type: "ra_bill",
      title: bill.title || `RA Bill: ${bill.billNumber || `RA-${bill.id}`}`,
      referenceNumber: bill.referenceNumber || bill.billNumber || `RA-${String(bill.id).padStart(4, "0")}`,
      projectId: bill.projectId ?? null,
      projectName: bill.projectName || projectLabel,
      requesterOrVendor: "Measurement & Billing",
      amountOrQuantity: fmtMoney(Number(bill.amount || bill.grossAmount || 0)),
      status: bill.status || "submitted",
      details: bill.notes || undefined,
      createdAt: bill.date,
    });
  });

  variationOrders.forEach((vo: any) => {
    items.push({
      id: vo.id,
      type: "variation_order",
      title: vo.title || "Variation Order",
      referenceNumber: vo.referenceNumber || `VO-${String(vo.id).padStart(4, "0")}`,
      projectId: vo.projectId ?? null,
      projectName: vo.projectName || projectLabel,
      requesterOrVendor: vo.submittedBy || (vo.status === "pm_approved" ? "Client Approval" : "PM Approval"),
      amountOrQuantity: fmtMoney(Number(vo.amount || 0)),
      status: vo.status || "submitted",
      details: vo.notes || undefined,
      createdAt: vo.date,
      lineItems: Array.isArray(vo.items) ? vo.items : undefined,
      rawMeta: { reason: vo.reason },
    });
  });

  measurementBooks.forEach((mb: any) => {
    items.push({
      id: mb.id,
      type: "measurement_book",
      title: mb.title || "Measurement Book",
      referenceNumber: mb.referenceNumber || `MB-${String(mb.id).padStart(4, "0")}`,
      projectId: mb.projectId ?? null,
      projectName: mb.projectName || projectLabel,
      requesterOrVendor: mb.submittedBy || (mb.status === "verified" ? "Ready to Certify" : "Verify Quantities"),
      amountOrQuantity: Number(mb.amount || 0) > 0 ? fmtMoney(Number(mb.amount)) : `${mb.items?.length || 0} MB items`,
      status: mb.status || "submitted",
      details: mb.notes || undefined,
      createdAt: mb.date,
      lineItems: Array.isArray(mb.items) ? mb.items : undefined,
    });
  });

  return items;
}

interface MobileApprovalDetailDialogProps {
  item: MobileApprovalItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canAct?: boolean;
  onActionComplete?: () => void;
}

export function MobileApprovalDetailDialog({
  item,
  open,
  onOpenChange,
  canAct = true,
  onActionComplete,
}: MobileApprovalDetailDialogProps) {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [returnMode, setReturnMode] = useState(false);
  const [returnNote, setReturnNote] = useState("");

  if (!item) return null;

  const meta = item.rawMeta || {};
  const projectDeepLink = getProjectDeepLinkForItem(item);
  const isPendingStatus = [
    "submitted",
    "pending",
    "pending_approval",
    "revision_requested",
    "verified",
    "pm_approved",
    "review",
    "draft",
  ].includes(String(item.status || "").toLowerCase());

  const runAction = async (action: "approve" | "reject") => {
    setSubmitting(true);
    try {
      await executeMobileApprovalAction(item, action, returnNote);
      await invalidateWorkflowQueries(qc, item.projectId);
      toast({
        title: action === "approve" ? "Approved & Synced" : "Returned / Updated",
        description: `${item.referenceNumber} has been updated in the project.`,
      });
      setReturnMode(false);
      setReturnNote("");
      onOpenChange(false);
      onActionComplete?.();
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: formatFriendlyErrorMessage(err, "Unable to complete action."),
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const machineryList: string[] = Array.isArray(meta.machinery)
    ? meta.machinery.map((m: any) => (typeof m === "string" ? m : m?.name || m?.label || JSON.stringify(m)))
    : typeof meta.machinery === "string" && meta.machinery.trim()
      ? [meta.machinery.trim()]
      : [];

  const quantitiesList: any[] = Array.isArray(meta.quantities) ? meta.quantities : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setReturnMode(false);
          setReturnNote("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl p-4 sm:p-5">
        <DialogHeader className="text-left space-y-1">
          <div className="flex items-center justify-between gap-2 flex-wrap pr-6">
            <div className="flex items-center gap-1.5">
              <Badge variant="outline" className="font-mono text-[10px]">
                {item.referenceNumber}
              </Badge>
              <Badge variant="secondary" className="text-[10px] uppercase">
                {item.type.replace(/_/g, " ")}
              </Badge>
            </div>
            <Badge
              variant="outline"
              className="text-[10px] capitalize bg-primary/5 text-primary border-primary/20"
            >
              {String(item.status || "submitted").replace(/_/g, " ")}
            </Badge>
          </div>
          <DialogTitle className="text-base font-bold leading-snug pt-1">{item.title}</DialogTitle>
          <DialogDescription className="text-xs flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{item.requesterOrVendor}</span>
            {item.createdAt && (
              <span>
                ·{" "}
                {new Date(item.createdAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs py-1">
          {/* Project Banner + Deep Link */}
          {item.projectName && (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/50 border border-border/70">
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="w-4 h-4 text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase text-muted-foreground font-semibold">Project</p>
                  <p className="font-bold text-foreground truncate">{item.projectName}</p>
                </div>
              </div>
              {projectDeepLink && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-[11px] rounded-lg shrink-0 gap-1"
                  onClick={() => {
                    onOpenChange(false);
                    setLocation(projectDeepLink);
                  }}
                >
                  Open in Project <ArrowUpRight className="w-3 h-3" />
                </Button>
              )}
            </div>
          )}

          {/* DPR Full Breakdown */}
          {item.type === "dpr" && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-xl border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase">Skilled</p>
                  <p className="text-sm font-bold text-foreground">{meta.skilledLabour ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase">Unskilled</p>
                  <p className="text-sm font-bold text-foreground">{meta.unSkilledLabour ?? 0}</p>
                </div>
                <div className="p-2.5 rounded-xl border bg-primary/5 border-primary/20">
                  <p className="text-[10px] text-primary uppercase font-semibold">Total Labour</p>
                  <p className="text-sm font-bold text-primary">
                    {meta.totalLabour ?? (Number(meta.skilledLabour || 0) + Number(meta.unSkilledLabour || 0))}
                  </p>
                </div>
              </div>

              {(meta.weather || meta.supervisor) && (
                <div className="grid grid-cols-2 gap-2">
                  {meta.weather && (
                    <div className="p-2 rounded-lg bg-muted/40 border">
                      <span className="text-[10px] text-muted-foreground block">Weather</span>
                      <span className="font-semibold capitalize">{meta.weather}</span>
                    </div>
                  )}
                  {meta.supervisor && (
                    <div className="p-2 rounded-lg bg-muted/40 border">
                      <span className="text-[10px] text-muted-foreground block">Supervisor</span>
                      <span className="font-semibold">{meta.supervisor}</span>
                    </div>
                  )}
                </div>
              )}

              {item.revisionNotes && (
                <div className="p-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900">
                  <p className="font-bold text-[11px]">Revision Note</p>
                  <p className="mt-0.5">{item.revisionNotes}</p>
                </div>
              )}

              {item.details && (
                <div className="p-3 rounded-xl border bg-muted/30 space-y-1">
                  <p className="font-bold text-[11px] text-foreground flex items-center gap-1.5">
                    <HardHat className="w-3.5 h-3.5 text-primary" /> Work Executed
                  </p>
                  <RichTextViewer content={item.details} />
                </div>
              )}

              {machineryList.length > 0 && (
                <div className="p-3 rounded-xl border bg-card space-y-1.5">
                  <p className="font-bold text-[11px] text-foreground flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-blue-600" /> Machinery & Equipment
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {machineryList.map((m, idx) => (
                      <Badge key={idx} variant="secondary" className="text-[11px]">
                        {m}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {quantitiesList.length > 0 && (
                <div className="p-3 rounded-xl border bg-card space-y-1.5">
                  <p className="font-bold text-[11px] text-foreground flex items-center gap-1.5">
                    <ClipboardList className="w-3.5 h-3.5 text-emerald-600" /> Quantities Executed
                  </p>
                  <div className="divide-y divide-border/60">
                    {quantitiesList.map((q: any, idx: number) => (
                      <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-foreground">{q.item || q.description || q.name || `Item ${idx + 1}`}</span>
                        <span className="font-mono font-semibold text-foreground shrink-0">
                          {q.quantity ?? q.qty ?? 0} {q.unit || ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {meta.hindrances && String(meta.hindrances).trim() && (
                <div className="p-2.5 rounded-xl border border-rose-200 bg-rose-50/70 text-rose-900 space-y-0.5">
                  <p className="font-bold text-[11px] flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> Hindrances / Site Blockers
                  </p>
                  <p>{String(meta.hindrances)}</p>
                </div>
              )}

              {item.pdfUrl && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full rounded-xl h-9 text-xs gap-1.5"
                  onClick={() => {
                    void downloadAuthenticated(item.pdfUrl!, { openInTab: true }).catch((e) =>
                      toast({
                        variant: "destructive",
                        title: "PDF Download Failed",
                        description: formatFriendlyErrorMessage(e, "Unable to open DPR PDF."),
                      })
                    );
                  }}
                >
                  <Download className="w-3.5 h-3.5" /> Open Full DPR PDF Report
                </Button>
              )}
            </div>
          )}

          {/* Task Review Full Breakdown */}
          {item.type === "task_review" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase">Priority</p>
                  <p className="font-bold capitalize">{meta.priority || "medium"}</p>
                </div>
                <div className="p-2.5 rounded-xl border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase">Progress</p>
                  <p className="font-bold text-primary">{item.amountOrQuantity}</p>
                </div>
              </div>
              {meta.measuredQty && (
                <div className="p-2.5 rounded-xl border bg-emerald-50/60 border-emerald-200 text-emerald-900">
                  <span className="text-[10px] uppercase font-bold block">Measured Quantity Logged</span>
                  <span className="font-mono font-bold text-sm">{meta.measuredQty}</span>
                </div>
              )}
              {(meta.startDate || meta.endDate) && (
                <div className="p-2.5 rounded-xl border bg-muted/30 flex items-center gap-2 text-muted-foreground">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {meta.startDate ? `Start: ${String(meta.startDate).slice(0, 10)}` : ""}{" "}
                    {meta.endDate ? `· Due: ${String(meta.endDate).slice(0, 10)}` : ""}
                  </span>
                </div>
              )}
              {item.details && (
                <div className="p-3 rounded-xl border bg-muted/30 space-y-1">
                  <p className="font-bold text-[11px] text-foreground">Task Scope & Site Notes</p>
                  <RichTextViewer content={item.details} />
                </div>
              )}
            </div>
          )}

          {/* Non-DPR Details & Line Items (MR / Expense / RA Bill / VO / MB) */}
          {item.type !== "dpr" && item.type !== "task_review" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase">Amount / Qty</p>
                  <p className="text-sm font-bold text-foreground">{item.amountOrQuantity}</p>
                </div>
                <div className="p-2.5 rounded-xl border bg-card">
                  <p className="text-[10px] text-muted-foreground uppercase">
                    {item.category ? "Category" : meta.urgency ? "Urgency" : "Stage"}
                  </p>
                  <p className="text-sm font-bold capitalize">
                    {item.category || meta.urgency || String(item.status || "").replace(/_/g, " ")}
                  </p>
                </div>
              </div>

              {meta.requiredDate && (
                <div className="p-2 rounded-lg bg-muted/40 border flex items-center gap-1.5 text-muted-foreground">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Required By: {new Date(meta.requiredDate).toLocaleDateString("en-IN")}</span>
                </div>
              )}

              {meta.reason && (
                <div className="p-2.5 rounded-xl border bg-amber-50/50 border-amber-200 space-y-0.5">
                  <p className="font-bold text-[11px] text-amber-900">Variation Reason</p>
                  <p className="text-amber-950">{meta.reason}</p>
                </div>
              )}

              {item.details && (
                <div className="p-3 rounded-xl border bg-muted/30 space-y-1">
                  <p className="font-bold text-[11px] text-foreground">Submitted Description / Notes</p>
                  <RichTextViewer content={item.details} />
                </div>
              )}

              {Array.isArray(item.lineItems) && item.lineItems.length > 0 && (
                <div className="p-3 rounded-xl border bg-card space-y-1.5">
                  <p className="font-bold text-[11px] text-foreground flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-primary" /> Itemized Breakdown ({item.lineItems.length})
                  </p>
                  <div className="divide-y divide-border/60">
                    {item.lineItems.map((li: any, idx: number) => (
                      <div key={li.id || idx} className="py-1.5 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">
                            {li.materialName || li.description || li.itemName || `Line Item #${idx + 1}`}
                          </p>
                          {(li.locationTag || li.specifications || li.notes) && (
                            <p className="text-[10px] text-muted-foreground">
                              {li.locationTag || li.specifications || li.notes}
                            </p>
                          )}
                        </div>
                        <span className="font-mono text-[11px] font-semibold shrink-0 text-foreground">
                          {li.calculatedQty ?? li.requestedQty ?? li.quantity ?? li.qty ?? ""} {li.unit || ""}
                          {li.amount ? ` · ₹${Number(li.amount).toLocaleString("en-IN")}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Photos / Receipts Gallery */}
          {Array.isArray(item.photos) && item.photos.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-bold text-[11px] text-foreground">Attachments / Site Photos ({item.photos.length})</p>
              <div className="grid grid-cols-3 gap-2">
                {item.photos.map((p: any, idx: number) => {
                  const src = typeof p === "string" ? p : p?.url;
                  if (!src) return null;
                  return (
                    <button
                      key={`${src}-${idx}`}
                      type="button"
                      onClick={() => {
                        void downloadAuthenticated(src, { openInTab: true }).catch((err: any) =>
                          toast({
                            variant: "destructive",
                            title: "Unable to open attachment",
                            description: formatFriendlyErrorMessage(err, "Could not load file."),
                          })
                        );
                      }}
                      className="aspect-square rounded-xl overflow-hidden border bg-muted focus:ring-2 focus:ring-primary/50"
                    >
                      <ResolvedImage
                        src={src}
                        alt={typeof p === "string" ? `Photo ${idx + 1}` : p?.caption || `Photo ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Return / Revision Remarks Input */}
          {returnMode && (
            <div className="space-y-1.5 pt-1">
              <p className="font-bold text-[11px] text-destructive">Instructions / Revision Remarks</p>
              <Textarea
                rows={3}
                value={returnNote}
                onChange={(e) => setReturnNote(e.target.value)}
                placeholder="Explain what needs correction or verification..."
                className="text-xs rounded-xl"
              />
            </div>
          )}
        </div>

        <DialogFooter className="flex flex-row gap-2 pt-2 border-t border-border/60">
          {returnMode ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 rounded-xl"
                onClick={() => setReturnMode(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="flex-1 rounded-xl font-semibold"
                onClick={() => void runAction("reject")}
                disabled={submitting}
              >
                Confirm Return
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl"
                onClick={() => onOpenChange(false)}
              >
                Close
              </Button>
              {canAct && isPendingStatus && (
                <>
                  {item.type !== "measurement_book" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={submitting}
                      className="flex-1 rounded-xl text-destructive border-destructive/30 hover:bg-destructive/10"
                      onClick={() => setReturnMode(true)}
                    >
                      <X className="w-3.5 h-3.5 mr-1" />
                      {item.type === "dpr" || item.type === "ra_bill" || item.type === "task_review"
                        ? "Send Back"
                        : "Reject"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={submitting}
                    className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    onClick={() => void runAction("approve")}
                  >
                    <Check className="w-3.5 h-3.5 mr-1 stroke-[3]" />
                    {item.type === "task_review" ? "Complete (100%)" : "Approve"}
                  </Button>
                </>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
