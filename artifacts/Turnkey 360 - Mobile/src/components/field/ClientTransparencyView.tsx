import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser } from "@workspace/api-client-react";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { downloadAuthenticated, parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import {
  ShieldCheck,
  CheckCircle2,
  Clock,
  XCircle,
  FileText,
  Camera,
  Layers,
  Award,
  Download,
  AlertCircle,
  Calendar,
  Sparkles,
  ExternalLink,
  MessageSquare,
  HelpCircle,
  Plus,
  Send,
  Wrench,
  Receipt,
  FileSpreadsheet,
  FileSignature,
  DollarSign,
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

interface ClientTransparencyViewProps {
  projectId: number;
  canViewFinancials?: boolean;
}

export const ClientTransparencyView: React.FC<ClientTransparencyViewProps> = ({
  projectId,
  canViewFinancials = true,
}) => {
  const queryClient = useQueryClient();
  const { data: currentUser } = useGetCurrentUser();
  const canSignOffVariations = ["super_admin", "admin", "viewer"].includes(currentUser?.activeRole || "");
  const [activeSection, setActiveSection] = useState<
    "overview" | "ipc" | "variations" | "finishes" | "rfis" | "dlp" | "handover" | "gallery"
  >("overview");

  // Finish Action Modal
  const [selectedFinishForAction, setSelectedFinishForAction] = useState<any | null>(null);
  const [actionType, setActionType] = useState<"approved" | "rejected" | "sample_requested">("approved");
  const [clientRemarks, setClientRemarks] = useState("");
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);

  // New RFI Modal
  const [isRfiModalOpen, setIsRfiModalOpen] = useState(false);
  const [rfiForm, setRfiForm] = useState({
    subject: "",
    category: "finish_selection",
    question: "",
    proposedSolution: "",
    drawingReference: "",
    priority: "medium",
  });

  // New DLP Defect Modal
  const [isDefectModalOpen, setIsDefectModalOpen] = useState(false);
  const [defectForm, setDefectForm] = useState({
    title: "",
    location: "",
    trade: "Carpentry",
    description: "",
    severity: "minor",
  });

  // Client Payment Advice Modal
  const [isPaymentAdviceModalOpen, setIsPaymentAdviceModalOpen] = useState(false);
  const [paymentAdviceForm, setPaymentAdviceForm] = useState({
    invoiceId: "",
    raBillId: "",
    paidAmount: "",
    paymentReference: "",
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMode: "neft",
    remarks: "",
  });

  // 1. Query Client Dossier (Commercial-Masked)
  const { data: dossier, isLoading: isDossierLoading, isError: isDossierError, error: dossierError, refetch: refetchDossier } = useQuery({
    queryKey: ["client-portal-dashboard", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/dashboard?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 2. Query Material Finishes
  const { data: materials = [] } = useQuery({
    queryKey: ["client-portal-materials", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/materials?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 3. Query Digital Handover Set
  const { data: handoverItems = [] } = useQuery({
    queryKey: ["client-portal-handover", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/handover?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 4. Query Client RFIs
  const { data: rfis = [] } = useQuery({
    queryKey: ["client-portal-rfis", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/rfis?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 5. Query Client DLP Defects
  const { data: dlpDefects = [] } = useQuery({
    queryKey: ["client-portal-dlp-defects", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/dlp-defects?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 6. Query Variation Orders for Project
  const { data: variations = [] } = useQuery({
    queryKey: ["client-portal-variations", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/variation-orders?projectId=${projectId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  // 7. Finish Action Mutation
  const finishActionMutation = useMutation({
    mutationFn: async ({ id, action, remarks }: { id: number; action: string; remarks: string }) => {
      const res = await fetch(`/api/client-portal/materials/${id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action, remarks }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-portal-materials", projectId] });
      setIsActionModalOpen(false);
      setSelectedFinishForAction(null);
      setClientRemarks("");
    },
  });

  // 8. Submit RFI Mutation
  const submitRfiMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/client-portal/rfis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...payload, projectId }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-portal-rfis", projectId] });
      setIsRfiModalOpen(false);
      setRfiForm({
        subject: "",
        category: "finish_selection",
        question: "",
        proposedSolution: "",
        drawingReference: "",
        priority: "medium",
      });
    },
  });

  // 9. Submit DLP Defect Mutation
  const submitDefectMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/client-portal/dlp-defects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, projectId }),
      });
      if (!res.ok) throw new Error("Failed to log defect");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-portal-dlp-defects", projectId] });
      setIsDefectModalOpen(false);
      setDefectForm({ title: "", location: "", trade: "Finishes", description: "", severity: "minor" });
    },
  });

  // 10. Client Variation Action Mutation
  const clientVoActionMutation = useMutation({
    mutationFn: async ({ id, action, remarks }: { id: number; action: string; remarks?: string }) => {
      const res = await fetch(`/api/client-portal/variations/${id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, clientRemarks: remarks }),
      });
      if (!res.ok) throw new Error("Failed to sign variation order");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-portal-variations", projectId] });
      queryClient.invalidateQueries({ queryKey: ["client-portal-dashboard", projectId] });
    },
  });

  // 11. Client Payment Advice Mutation
  const paymentAdviceMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/client-portal/payment-advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...payload, projectId }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["client-portal-dashboard", projectId] });
      setIsPaymentAdviceModalOpen(false);
      setPaymentAdviceForm({
        invoiceId: "",
        raBillId: "",
        paidAmount: "",
        paymentReference: "",
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMode: "neft",
        remarks: "",
      });
    },
  });

  const comm = dossier?.commercialSummary || {
    originalContractValue: 0,
    approvedVariationsValue: 0,
    revisedContractValue: 0,
    certifiedBilled: 0,
    totalInvoiced: 0,
    totalCollected: 0,
    balanceReceivable: 0,
    collectionPercentage: 0,
  };

  const project = dossier?.project;
  const snags = dossier?.snags;
  const gallery = dossier?.sitePhotoGallery || [];

  if (isDossierError) {
    return (
      <div className="p-6 rounded-xl border border-destructive/40 bg-destructive/5 text-center space-y-3">
        <p className="text-sm font-medium text-destructive">
          {formatFriendlyErrorMessage(dossierError, "Unable to load client portal information right now.")}
        </p>
        <Button size="sm" variant="outline" onClick={() => refetchDossier()}>
          Try Again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Navigation */}
      <div className="p-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-xl shadow-md border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30 text-[10px] uppercase font-bold tracking-wider">
                Client Transparency Portal
              </Badge>
              <span className="text-xs text-slate-300 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Commercial Confidentiality Masked
              </span>
            </div>
            <h2 className="text-xl font-bold">{project?.name || "Client Project Portal"}</h2>
            <p className="text-xs text-slate-300">
              Employer: {project?.clientName || "—"} • Location: {project?.location || "—"}
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => setIsRfiModalOpen(true)}
              className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs gap-1 shadow-sm"
            >
              <HelpCircle className="h-3.5 w-3.5" /> Submit Client RFI
            </Button>
            {canViewFinancials && (
              <Button
                size="sm"
                onClick={() => setIsPaymentAdviceModalOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs gap-1 shadow-sm font-semibold"
              >
                <Receipt className="h-3.5 w-3.5" /> Log Payment Advice
              </Button>
            )}
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain border-t border-slate-800/80 pt-3 pb-0.5">
          {[
            { id: "overview", label: "Executive Overview", count: null },
            ...(canViewFinancials
              ? [
                  { id: "ipc", label: "Payment Certificates (IPC)", count: null },
                  { id: "variations", label: "Variation Approvals", count: variations.length },
                ]
              : []),
            { id: "finishes", label: "Finish Approvals", count: materials.length },
            { id: "rfis", label: "Client RFIs & Queries", count: rfis.length },
            { id: "dlp", label: "Warranty DLP Snags", count: dlpDefects.length },
            { id: "handover", label: "Handover Dossier", count: handoverItems.length },
            { id: "gallery", label: "Site Photos", count: gallery.length },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={(e) => {
                setActiveSection(tab.id as any);
                e.currentTarget.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap transition-all ${
                activeSection === tab.id
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {tab.label} {tab.count !== null && `(${tab.count})`}
            </button>
          ))}
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 1: EXECUTIVE OVERVIEW
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "overview" && (
        <div className="space-y-6">
          {/* Executive KPI Grid */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 bg-card border rounded-xl space-y-1 shadow-xs">
              <span className="text-xs text-muted-foreground font-medium">Physical Work Progress</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-foreground">{project?.overallProgressPercent || 0}%</span>
                <span className="text-xs text-emerald-600 font-semibold">On Schedule</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 mt-2 overflow-hidden">
                <div
                  className="bg-emerald-600 h-2 rounded-full transition-all"
                  style={{ width: `${project?.overallProgressPercent || 0}%` }}
                />
              </div>
            </div>

            {canViewFinancials && (
              <>
                <div className="p-4 bg-card border rounded-xl space-y-1 shadow-xs">
                  <span className="text-xs text-muted-foreground font-medium">Contract Value (Revised)</span>
                  <div className="flex items-baseline gap-1 font-mono">
                    <span className="text-2xl font-black text-foreground">
                      {formatMoney(comm.revisedContractValue, undefined, { compact: true })}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    Base: {formatMoney(comm.originalContractValue, undefined, { compact: true })} + VOs: {formatMoney(comm.approvedVariationsValue, undefined, { compact: true })}
                  </span>
                </div>

                <div className="p-4 bg-card border rounded-xl space-y-1 shadow-xs">
                  <span className="text-xs text-muted-foreground font-medium">Certified Progressive Billing</span>
                  <div className="flex items-baseline gap-1 font-mono">
                    <span className="text-2xl font-black text-blue-600">
                      {formatMoney(comm.certifiedBilled, undefined, { compact: true })}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">Form 26 Verified RA Bills</span>
                </div>
              </>
            )}

            <div className="p-4 bg-card border rounded-xl space-y-1 shadow-xs">
              <span className="text-xs text-muted-foreground font-medium">Quality & Snags Status</span>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-foreground">{snags?.resolutionRatePercent ?? 0}%</span>
                <span className="text-xs text-emerald-600 font-semibold">{snags?.closed || 0} Resolved</span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {snags?.open || 0} active snags under rectification
              </span>
            </div>
          </div>

          {/* Milestone Delivery Schedule */}
          <div className="p-5 bg-card border rounded-xl space-y-3 shadow-xs">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary" /> Key Milestone Delivery Schedule
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {dossier?.milestones?.map((m: any) => (
                <div key={m.id} className="p-3 bg-muted/30 border rounded-lg space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-xs text-foreground line-clamp-1">{m.title}</span>
                    <Badge variant={m.status === "completed" ? "default" : "secondary"} className="text-[10px] capitalize">
                      {m.status}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Completion:</span>
                    <span className="font-bold text-foreground">{m.progress || 0}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                    <div className="bg-primary h-1.5 rounded-full" style={{ width: `${m.progress || 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 2: INTERIM PAYMENT CERTIFICATES & PAYMENT ADVICE
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "ipc" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">Interim Payment Certificates (IPC) & Progressive Billing</h3>
                <p className="text-xs text-slate-500">
                  Detailed Form 26 progressive certification ledger with verified physical measurements and statutory deductions.
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => setIsPaymentAdviceModalOpen(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1 w-full sm:w-auto shrink-0"
              >
                <Receipt className="h-3.5 w-3.5" /> Submit Client Payment Advice
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-100">
                <div className="text-slate-500">Total Certified to Date</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {formatMoney(comm.certifiedBilled, undefined, { compact: true })}
                </div>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-100">
                <div className="text-slate-500">Total Paid by Client</div>
                <div className="text-xl font-bold text-emerald-600 mt-1">
                  {formatMoney(comm.totalCollected, undefined, { compact: true })}
                </div>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-100">
                <div className="text-slate-500">Net Due / Certified Balance</div>
                <div className="text-xl font-bold text-amber-600 mt-1">
                  {formatMoney(comm.balanceReceivable, undefined, { compact: true })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 3: VARIATION ORDER (VO) DIGITAL SIGN-OFF
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "variations" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="text-base font-bold text-slate-900">Client Scope Variation Review & Digital Sign-Off</h3>
            <span className="text-xs text-slate-500">Authorized client decisions update the contract baseline automatically.</span>
          </div>

          {variations.length === 0 ? (
            <div className="rounded-xl border border-dashed p-10 text-center text-xs text-slate-500">
              No variation orders submitted for client approval.
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {variations.map((vo: any) => (
                <div key={vo.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-700">{vo.voNumber}</span>
                        <Badge
                          variant="outline"
                          className={
                            vo.status === "client_approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : vo.status === "submitted"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-slate-100 text-slate-700"
                          }
                        >
                          {vo.status.toUpperCase()}
                        </Badge>
                      </div>
                      <h4 className="mt-1 text-sm font-bold text-slate-900">{vo.title}</h4>
                    </div>

                    <div className="text-right">
                      <div className="text-xs text-slate-400">Net Impact</div>
                      <div className="text-base font-bold text-indigo-700">
                        {formatMoney(Math.round(Number(vo.totalAmount || 0)))}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                    {vo.description || "Scope addition requested during coordination meeting"}
                  </p>

                  <div className="flex items-center justify-between text-xs text-slate-500 border-t pt-2.5">
                    <span>Timeline Adjustment: +{vo.daysExtension || 0} Days</span>

                    {vo.status === "client_approved" ? (
                      <span className="text-emerald-600 font-bold flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Digitally Approved
                      </span>
                    ) : vo.status === "client_rejected" || vo.status === "rejected" ? (
                      <span className="text-rose-600 font-semibold flex items-center gap-1">
                        <XCircle className="h-3.5 w-3.5" /> Revision Requested
                      </span>
                    ) : canSignOffVariations ? (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={clientVoActionMutation.isPending}
                          onClick={() => clientVoActionMutation.mutate({ id: vo.id, action: "client_reject" })}
                          className="h-7 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                        >
                          Request Revision
                        </Button>
                        <Button
                          size="sm"
                          disabled={clientVoActionMutation.isPending}
                          onClick={() => clientVoActionMutation.mutate({ id: vo.id, action: "client_approve" })}
                          className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          Digital Sign-Off
                        </Button>
                      </div>
                    ) : (
                      <span className="text-amber-600 font-medium">Awaiting Client Sign-Off</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 4: MATERIAL FINISH APPROVALS
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "finishes" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="font-bold text-sm text-foreground">Architectural Finish Selection & Sample Approvals</h3>
            <span className="text-xs text-muted-foreground">Select samples to review, approve or request mockups.</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {materials.map((mat: any) => (
              <div key={mat.id} className="p-4 bg-card border rounded-xl space-y-3 shadow-xs hover:border-primary/50 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Badge variant="outline" className="text-[10px] capitalize mb-1">
                      {mat.category}
                    </Badge>
                    <h4 className="font-bold text-sm text-foreground">{mat.itemDescription}</h4>
                    <p className="text-xs text-muted-foreground mt-0.5">{mat.brandSpecification}</p>
                    {mat.locationTag && (
                      <span className="text-[11px] text-primary/80 font-medium block mt-1">
                        📍 Area: {mat.locationTag}
                      </span>
                    )}
                  </div>

                  <Badge
                    variant={
                      mat.clientStatus === "approved"
                        ? "default"
                        : mat.clientStatus === "sample_requested"
                        ? "secondary"
                        : mat.clientStatus === "rejected"
                        ? "destructive"
                        : "outline"
                    }
                    className="capitalize text-xs font-semibold"
                  >
                    {mat.clientStatus.replace("_", " ")}
                  </Badge>
                </div>

                {mat.samplePhotoUrl && (
                  <div className="rounded-lg overflow-hidden border aspect-video max-h-36 bg-muted">
                    <ResolvedImage src={mat.samplePhotoUrl} alt={mat.itemDescription} className="w-full h-full object-cover" />
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t">
                  <span className="text-[11px] text-muted-foreground">
                    {mat.clientActionAt ? `Decided ${new Date(mat.clientActionAt).toLocaleDateString()}` : "Pending Client Review"}
                  </span>

                  <Button
                    size="sm"
                    variant={mat.clientStatus === "pending" ? "default" : "outline"}
                    onClick={() => {
                      setSelectedFinishForAction(mat);
                      setActionType(mat.clientStatus === "approved" ? "approved" : "approved");
                      setClientRemarks(mat.clientRemarks || "");
                      setIsActionModalOpen(true);
                    }}
                    className="text-xs h-7"
                  >
                    {mat.clientStatus === "pending" ? "Review Sample" : "Change Decision"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 5: CLIENT REQUESTS FOR INFORMATION (RFI)
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "rfis" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">Client Clarifications & Requests For Information</h3>
              <p className="text-xs text-slate-500">Ask architectural and technical queries directly to the contractor team.</p>
            </div>
            <Button
              size="sm"
              onClick={() => setIsRfiModalOpen(true)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1 w-full sm:w-auto shrink-0"
            >
              <Plus className="h-3.5 w-3.5" /> New Client Query
            </Button>
          </div>

          <div className="space-y-3">
            {rfis.map((rfi: any) => (
              <div key={rfi.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-700">{rfi.rfiNumber}</span>
                      <Badge
                        variant="outline"
                        className={
                          rfi.status === "responded"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : rfi.status === "in_review"
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }
                      >
                        {rfi.status.toUpperCase()}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px] capitalize">
                        {rfi.category}
                      </Badge>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-slate-900">{rfi.subject}</h4>
                  </div>

                  <span className="text-xs text-slate-400 font-medium">Due: {rfi.dueDate || "Standard SLA"}</span>
                </div>

                <div className="text-xs text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <div className="font-semibold text-slate-500 mb-0.5">Client Query:</div>
                  {rfi.question}
                </div>

                {rfi.response && (
                  <div className="text-xs text-indigo-950 bg-indigo-50/80 p-3 rounded-lg border border-indigo-100">
                    <div className="font-semibold text-indigo-700 mb-0.5 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600" /> Contractor Technical Response:
                    </div>
                    {rfi.response}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 6: DEFECT LIABILITY PERIOD (DLP) SNAGGING
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "dlp" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">Defect Liability Period (DLP) Warranty Snags</h3>
              <p className="text-xs text-slate-500">Report cosmetic or service defects during the 12-month post-handover warranty.</p>
            </div>
            <Button
              size="sm"
              onClick={() => setIsDefectModalOpen(true)}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs gap-1 w-full sm:w-auto shrink-0"
            >
              <Plus className="h-3.5 w-3.5" /> Log Warranty Snag
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {dlpDefects.map((def: any) => (
              <div key={def.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-700">{def.defectNumber}</span>
                      <Badge
                        variant="outline"
                        className={
                          def.status === "rectified" || def.status === "verified_closed"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }
                      >
                        {def.status.toUpperCase()}
                      </Badge>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-slate-900">{def.title}</h4>
                    <span className="text-xs text-slate-500">📍 {def.location} • Trade: {def.trade}</span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded border border-slate-100">{def.description}</p>

                {def.rectificationNotes && (
                  <div className="text-xs text-emerald-800 bg-emerald-50 p-2 rounded border border-emerald-100">
                    <span className="font-bold">Rectification:</span> {def.rectificationNotes}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 7: DIGITAL HANDOVER DOSSIER
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "handover" && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="font-bold text-sm text-foreground">Digital Handover Dossier &amp; Warranties</h3>
            <span className="text-xs text-muted-foreground">As-built drawings, O&amp;M manuals and statutory clearances.</span>
          </div>

          {handoverItems.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card p-6 text-center space-y-1.5">
              <Award className="w-6 h-6 text-muted-foreground mx-auto opacity-70" />
              <p className="text-xs font-semibold text-foreground">No handover documents uploaded yet</p>
              <p className="text-[11px] text-muted-foreground">
                As-built drawings, O&amp;M manuals, and warranty certificates will appear here once issued.
              </p>
            </div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="space-y-2.5 md:hidden" data-testid="handover-mobile-cards">
                {handoverItems.map((h: any) => (
                  <div key={h.id} className="rounded-xl border border-border/80 bg-card p-3.5 space-y-2.5 shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-foreground leading-snug break-words">{h.title}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                          {h.vendorName || "Turnkey PMC"}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                        {String(h.category || "document").replace(/_/g, " ")}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px]">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-semibold text-foreground">
                          Warranty: {h.warrantyPeriodYears ? `${h.warrantyPeriodYears} Yrs` : "N/A"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Verified
                        </span>
                      </div>

                      {h.documentUrl ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs gap-1 rounded-lg shrink-0"
                          onClick={() => downloadAuthenticated(h.documentUrl, { filename: `${h.title || "handover-record"}.pdf` })}
                        >
                          <Download className="w-3.5 h-3.5 text-primary" /> File
                        </Button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">No file</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block rounded-xl border overflow-x-auto bg-card">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted text-muted-foreground font-semibold border-b">
                    <tr>
                      <th className="py-2.5 px-4">Document / Record</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4">Issuing Partner</th>
                      <th className="py-2.5 px-4 text-center">Warranty (Years)</th>
                      <th className="py-2.5 px-4 text-center">Verified</th>
                      <th className="py-2.5 px-4 text-right">Download</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {handoverItems.map((h: any) => (
                      <tr key={h.id} className="hover:bg-muted/40 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-foreground">{h.title}</td>
                        <td className="py-2.5 px-4 capitalize text-muted-foreground">{String(h.category || "").replace(/_/g, " ")}</td>
                        <td className="py-2.5 px-4 text-muted-foreground">{h.vendorName || "Turnkey PMC"}</td>
                        <td className="py-2.5 px-4 text-center font-bold text-foreground">
                          {h.warrantyPeriodYears ? `${h.warrantyPeriodYears} Yrs` : "N/A"}
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {h.documentUrl ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => downloadAuthenticated(h.documentUrl, { filename: `${h.title || "handover-record"}.pdf` })}
                              className="h-7 text-xs gap-1 text-primary"
                            >
                              <Download className="w-3.5 h-3.5" /> File
                            </Button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          SECTION 8: SITE PHOTO STREAM
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeSection === "gallery" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
              <Camera className="w-4 h-4 text-emerald-600" /> Curated High-Resolution Progress Stream
            </h3>
            <span className="text-xs text-muted-foreground">Extracted from daily verified site DPRs</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {gallery.map((p: any, idx: number) => (
              <div key={idx} className="group relative rounded-xl overflow-hidden border bg-card shadow-xs">
                <div className="aspect-video w-full overflow-hidden bg-muted">
                  <ResolvedImage
                    src={p.photoUrl}
                    alt={p.caption}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-3 space-y-1">
                  <span className="text-xs font-semibold text-foreground line-clamp-1">{p.caption}</span>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>{new Date(p.date).toLocaleDateString()}</span>
                    <span>Logged by: {p.author}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: CLIENT FINISH ACTION */}
      <Dialog open={isActionModalOpen} onOpenChange={setIsActionModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Award className="w-5 h-5 text-primary" /> Material Finish Decision: {selectedFinishForAction?.itemDescription}
            </DialogTitle>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (selectedFinishForAction) {
                finishActionMutation.mutate({
                  id: selectedFinishForAction.id,
                  action: actionType,
                  remarks: clientRemarks,
                });
              }
            }}
            className="space-y-3 pt-2 text-xs"
          >
            <div>
              <label className="font-semibold block mb-1">Decision Action</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setActionType("approved")}
                  className={`p-2 rounded border text-center font-bold transition-colors ${
                    actionType === "approved" ? "bg-emerald-600 text-white border-emerald-600" : "bg-card text-foreground"
                  }`}
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => setActionType("sample_requested")}
                  className={`p-2 rounded border text-center font-bold transition-colors ${
                    actionType === "sample_requested" ? "bg-amber-500 text-white border-amber-500" : "bg-card text-foreground"
                  }`}
                >
                  Mockup Sample
                </button>
                <button
                  type="button"
                  onClick={() => setActionType("rejected")}
                  className={`p-2 rounded border text-center font-bold transition-colors ${
                    actionType === "rejected" ? "bg-red-600 text-white border-red-600" : "bg-card text-foreground"
                  }`}
                >
                  Reject
                </button>
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">Client Remarks / Instructions</label>
              <textarea
                rows={3}
                required
                value={clientRemarks}
                onChange={(e) => setClientRemarks(e.target.value)}
                placeholder="Enter comments for site engineering team..."
                className="w-full border rounded p-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsActionModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={finishActionMutation.isPending} className="bg-primary text-primary-foreground">
                {finishActionMutation.isPending ? "Submitting..." : "Submit Decision"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: SUBMIT CLIENT RFI */}
      <Dialog open={isRfiModalOpen} onOpenChange={setIsRfiModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <HelpCircle className="h-5 w-5 text-indigo-600" /> Submit Technical Clarification / RFI
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold">Subject</Label>
              <Input
                value={rfiForm.subject}
                onChange={(e) => setRfiForm({ ...rfiForm, subject: e.target.value })}
                placeholder="e.g. Conference Room Acoustic Glass Spec"
                className="mt-1 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-semibold">Category</Label>
                <select
                  value={rfiForm.category}
                  onChange={(e) => setRfiForm({ ...rfiForm, category: e.target.value })}
                  className="mt-1 w-full rounded-md border p-1.5 text-xs"
                >
                  <option value="finish_selection">Finishes & Samples</option>
                  <option value="architectural">Architectural Design</option>
                  <option value="mep">MEP / HVAC / Electrical</option>
                  <option value="commercial">Commercial / Billing</option>
                </select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Priority</Label>
                <select
                  value={rfiForm.priority}
                  onChange={(e) => setRfiForm({ ...rfiForm, priority: e.target.value })}
                  className="mt-1 w-full rounded-md border p-1.5 text-xs"
                >
                  <option value="urgent">Urgent (24h)</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold">Question / Clarification Details</Label>
              <Textarea
                rows={3}
                value={rfiForm.question}
                onChange={(e) => setRfiForm({ ...rfiForm, question: e.target.value })}
                placeholder="Describe your technical query or design specification verification..."
                className="mt-1 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Drawing / Plan Reference (Optional)</Label>
              <Input
                value={rfiForm.drawingReference}
                onChange={(e) => setRfiForm({ ...rfiForm, drawingReference: e.target.value })}
                placeholder="e.g. DWG-L2-INT-004 Rev-2"
                className="mt-1 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsRfiModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => submitRfiMutation.mutate(rfiForm)}
              disabled={!rfiForm.subject || !rfiForm.question || submitRfiMutation.isPending}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
            >
              {submitRfiMutation.isPending ? "Sending..." : "Submit RFI"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: LOG CLIENT DLP DEFECT */}
      <Dialog open={isDefectModalOpen} onOpenChange={setIsDefectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Wrench className="h-5 w-5 text-rose-600" /> Report Warranty Snag (DLP)
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold">Defect Title</Label>
              <Input
                value={defectForm.title}
                onChange={(e) => setDefectForm({ ...defectForm, title: e.target.value })}
                placeholder="e.g. Boardroom Door Latch Alignment"
                className="mt-1 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-semibold">Location / Room</Label>
                <Input
                  value={defectForm.location}
                  onChange={(e) => setDefectForm({ ...defectForm, location: e.target.value })}
                  placeholder="e.g. Level 1 Boardroom Entry"
                  className="mt-1 text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Trade</Label>
                <select
                  value={defectForm.trade}
                  onChange={(e) => setDefectForm({ ...defectForm, trade: e.target.value })}
                  className="mt-1 w-full rounded-md border p-1.5 text-xs"
                >
                  <option value="Carpentry">Carpentry & Hardware</option>
                  <option value="Plumbing">Plumbing & Sanitary</option>
                  <option value="Electrical">Electrical & Lighting</option>
                  <option value="Painting">Painting & Surface</option>
                  <option value="HVAC">HVAC / Air Conditioning</option>
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold">Description of Defect</Label>
              <Textarea
                rows={3}
                value={defectForm.description}
                onChange={(e) => setDefectForm({ ...defectForm, description: e.target.value })}
                placeholder="Explain the operational defect observed..."
                className="mt-1 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsDefectModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => submitDefectMutation.mutate(defectForm)}
              disabled={!defectForm.title || !defectForm.location || !defectForm.description || submitDefectMutation.isPending}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              {submitDefectMutation.isPending ? "Logging..." : "Log Defect"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CLIENT PAYMENT ADVICE */}
      <Dialog open={isPaymentAdviceModalOpen} onOpenChange={setIsPaymentAdviceModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-600" /> Submit Client Payment Advice
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            {(dossier?.openInvoices?.length > 0 || dossier?.openRaBills?.length > 0) && (
              <div>
                <Label className="text-xs font-semibold">Against Invoice / Certified Milestone</Label>
                <select
                  value={
                    paymentAdviceForm.invoiceId
                      ? `inv:${paymentAdviceForm.invoiceId}`
                      : paymentAdviceForm.raBillId
                      ? `ra:${paymentAdviceForm.raBillId}`
                      : ""
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.startsWith("inv:")) {
                      const id = val.slice(4);
                      const inv = dossier.openInvoices?.find((x: any) => String(x.id) === id);
                      setPaymentAdviceForm((prev) => ({
                        ...prev,
                        invoiceId: id,
                        raBillId: inv?.raBillId ? String(inv.raBillId) : "",
                        paidAmount: inv?.totalWithTax ? String(Math.round(inv.totalWithTax)) : prev.paidAmount,
                      }));
                    } else if (val.startsWith("ra:")) {
                      const id = val.slice(3);
                      const bill = dossier.openRaBills?.find((x: any) => String(x.id) === id);
                      setPaymentAdviceForm((prev) => ({
                        ...prev,
                        invoiceId: "",
                        raBillId: id,
                        paidAmount: bill?.netBillableAmount ? String(Math.round(bill.netBillableAmount)) : prev.paidAmount,
                      }));
                    } else {
                      setPaymentAdviceForm((prev) => ({ ...prev, invoiceId: "", raBillId: "" }));
                    }
                  }}
                  className="mt-1 w-full rounded-md border p-1.5 text-xs bg-background"
                >
                  <option value="">-- Select Open Invoice / Certified RA Bill (optional) --</option>
                  {(dossier?.openInvoices || []).map((inv: any) => (
                    <option key={`inv-${inv.id}`} value={`inv:${inv.id}`}>
                      Invoice {inv.invoiceNumber} — {formatMoney(inv.totalWithTax)}
                    </option>
                  ))}
                  {(dossier?.openRaBills || []).map((bill: any) => (
                    <option key={`ra-${bill.id}`} value={`ra:${bill.id}`}>
                      {bill.billNumber} ({bill.milestone || "Certified Bill"}) — {formatMoney(bill.netBillableAmount)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <Label className="text-xs font-semibold">Amount Paid ({getCurrencySymbol()})</Label>
              <Input
                type="number"
                value={paymentAdviceForm.paidAmount}
                onChange={(e) => setPaymentAdviceForm({ ...paymentAdviceForm, paidAmount: e.target.value })}
                placeholder="e.g. 1180000"
                className="mt-1 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold">Bank UTR / Transaction Reference</Label>
              <Input
                value={paymentAdviceForm.paymentReference}
                onChange={(e) => setPaymentAdviceForm({ ...paymentAdviceForm, paymentReference: e.target.value })}
                placeholder="e.g. CMS-NEFT-998877"
                className="mt-1 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-semibold">Payment Date</Label>
                <Input
                  type="date"
                  value={paymentAdviceForm.paymentDate}
                  onChange={(e) => setPaymentAdviceForm({ ...paymentAdviceForm, paymentDate: e.target.value })}
                  className="mt-1 text-xs"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Payment Mode</Label>
                <select
                  value={paymentAdviceForm.paymentMode}
                  onChange={(e) => setPaymentAdviceForm({ ...paymentAdviceForm, paymentMode: e.target.value })}
                  className="mt-1 w-full rounded-md border p-1.5 text-xs"
                >
                  <option value="neft">NEFT / RTGS</option>
                  <option value="cms">CMS Client Receipt</option>
                  <option value="cheque">Bank Cheque</option>
                </select>
              </div>
            </div>
            <div>
              <Label className="text-xs font-semibold">Remarks (Optional)</Label>
              <Input
                value={paymentAdviceForm.remarks}
                onChange={(e) => setPaymentAdviceForm({ ...paymentAdviceForm, remarks: e.target.value })}
                placeholder="TDS deducted / bank transfer notes"
                className="mt-1 text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsPaymentAdviceModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() =>
                paymentAdviceMutation.mutate({
                  ...paymentAdviceForm,
                  invoiceId: paymentAdviceForm.invoiceId ? Number(paymentAdviceForm.invoiceId) : undefined,
                  raBillId: paymentAdviceForm.raBillId ? Number(paymentAdviceForm.raBillId) : undefined,
                })
              }
              disabled={!paymentAdviceForm.paidAmount || !paymentAdviceForm.paymentReference || paymentAdviceMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {paymentAdviceMutation.isPending ? "Recording..." : "Record Payment Advice"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
