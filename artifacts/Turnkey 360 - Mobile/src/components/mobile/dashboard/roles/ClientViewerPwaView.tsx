import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { RichNoteEditor, richHtmlToPlainText } from "@/components/mobile/RichNoteEditor";
import { RichTextViewer } from "@/components/mobile/RichTextViewer";
import { useToast } from "@/hooks/use-toast";
import { resolveMediaUrl, downloadAuthenticated, parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { NoProjectAssignedCard } from "@/components/mobile/NoProjectAssignedCard";
import {
  Eye,
  CheckCircle2,
  Camera,
  Receipt,
  HelpCircle,
  ShieldCheck,
  ArrowUpRight,
  MapPin,
  CreditCard,
  Plus,
} from "lucide-react";

const INR = (v: number) => formatMoney(v);

interface ClientViewerPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function ClientViewerPwaView({
  activeProject,
  onOpenProjectSheet,
}: ClientViewerPwaViewProps) {
  const { toast } = useToast();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const clientLabel = terminology.clientLabel || "Client";
  const defectLabel = terminology.defectLabel || "Defect";
  const queryClient = useQueryClient();
  const projectId = activeProject?.id;

  const [rfiModalOpen, setRfiModalOpen] = useState(false);
  const [rfiSubject, setRfiSubject] = useState("");
  const [rfiQuestionHtml, setRfiQuestionHtml] = useState("");

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    invoiceId: "",
    raBillId: "",
    paidAmount: "",
    paymentReference: "",
    remarks: "",
  });

  const { data: dossier } = useQuery({
    queryKey: ["client-portal-dashboard", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/dashboard?projectId=${projectId}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely<any>(res);
    },
    enabled: !!projectId,
  });

  const { data: finishesRaw } = useQuery<any[]>({
    queryKey: ["client-portal-materials", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/materials?projectId=${projectId}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely<any[]>(res);
    },
    enabled: !!projectId,
  });

  const { data: rfisRaw } = useQuery<any[]>({
    queryKey: ["client-portal-rfis", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/rfis?projectId=${projectId}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely<any[]>(res);
    },
    enabled: !!projectId,
  });

  const { data: dlpDefectsRaw } = useQuery<any[]>({
    queryKey: ["client-portal-dlp", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/client-portal/dlp-defects?projectId=${projectId}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely<any[]>(res);
    },
    enabled: !!projectId,
  });
  const finishes = Array.isArray(finishesRaw) ? finishesRaw : [];
  const rfis = Array.isArray(rfisRaw) ? rfisRaw : [];
  const dlpDefects = Array.isArray(dlpDefectsRaw) ? dlpDefectsRaw : [];

  const finishActionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: number; action: "approved" | "sample_requested" }) => {
      const res = await fetch(`/api/client-portal/materials/${id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action }),
      });
      return parseJsonResponseSafely<any>(res);
    },
    onSuccess: () => {
      toast({ title: "Finish Updated", description: "Your sign-off has been recorded." });
      queryClient.invalidateQueries({ queryKey: ["client-portal-materials", projectId] });
      queryClient.invalidateQueries({ queryKey: ["client-portal-dashboard", projectId] });
    },
    onError: (err: any) => {
      toast({ title: "Action Failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    },
  });

  const dlpVerifyMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/client-portal/dlp-defects/${id}/action`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "verify_close" }),
      });
      return parseJsonResponseSafely<any>(res);
    },
    onSuccess: () => {
      toast({ title: `${defectLabel} Closed`, description: "Verified and closed cleanly." });
      queryClient.invalidateQueries({ queryKey: ["client-portal-dlp", projectId] });
    },
    onError: (err: any) => {
      toast({ title: "Verification Failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    },
  });

  const handleSubmitRfi = async () => {
    if (!rfiSubject.trim() || !richHtmlToPlainText(rfiQuestionHtml).trim()) {
      toast({ title: "Missing Details", description: "Please enter a subject and question.", variant: "destructive" });
      return;
    }
    try {
      const res = await fetch("/api/client-portal/rfis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          subject: rfiSubject.trim(),
          category: "finish_selection",
          question: rfiQuestionHtml,
          priority: "medium",
        }),
      });
      await parseJsonResponseSafely<any>(res);
      toast({ title: "RFI Sent to PM", description: `Your query has been logged on ${siteLabel.toLowerCase()}.` });
      setRfiSubject("");
      setRfiQuestionHtml("");
      setRfiModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["client-portal-rfis", projectId] });
    } catch (err: any) {
      toast({ title: "RFI Failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    }
  };

  const handleSubmitPaymentAdvice = async () => {
    if (!payForm.paidAmount || !payForm.paymentReference) return;
    try {
      const res = await fetch("/api/client-portal/payment-advice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          invoiceId: payForm.invoiceId ? Number(payForm.invoiceId) : undefined,
          raBillId: payForm.raBillId ? Number(payForm.raBillId) : undefined,
          paidAmount: Number(payForm.paidAmount),
          paymentReference: payForm.paymentReference.trim(),
          remarks: payForm.remarks.trim(),
        }),
      });
      await parseJsonResponseSafely<any>(res);
      toast({ title: "Payment Advice Logged", description: "Accounts team notified for reconciliation." });
      setPayModalOpen(false);
      setPayForm({ invoiceId: "", raBillId: "", paidAmount: "", paymentReference: "", remarks: "" });
      queryClient.invalidateQueries({ queryKey: ["client-portal-dashboard", projectId] });
    } catch (err: any) {
      toast({ title: "Submission Failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    }
  };

  const pendingFinishes = (finishes || []).filter((f: any) => f.clientStatus === "pending");
  const rectifiedDlp = (dlpDefects || []).filter((d: any) => d.status === "rectified");
  const openInvoices = dossier?.openInvoices || [];
  const openRaBills = dossier?.openRaBills || [];
  const progressPct = dossier?.project?.overallProgressPercent ?? activeProject?.progress ?? 0;
  const photos = dossier?.sitePhotoGallery || [];

  if (!projectId) {
    return (
      <NoProjectAssignedCard
        roleLabel="your Client account"
        onCheckStatus={onOpenProjectSheet}
        secondaryActionLabel="Updates"
        secondaryActionHref="/communications"
      />
    );
  }

  return (
    <div className="space-y-4 pb-4">
      {/* Client Transparency Hero */}
      <Card className="rounded-2xl border-sky-500/20 bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 text-white shadow-sm">
        <CardContent className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <Badge className="bg-sky-500/20 text-sky-200 border-sky-400/30 text-[10px] mb-1">
                {clientLabel} Transparency Portal
              </Badge>
              <h2 className="text-base font-black leading-tight">
                {dossier?.project?.name || activeProject?.name}
              </h2>
              <p className="text-[11px] text-sky-200/80 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3" />
                {dossier?.project?.location || activeProject?.location || "Turnkey Site"}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="text-2xl font-black font-mono text-emerald-400">{progressPct}%</span>
              <span className="block text-[10px] uppercase tracking-wider text-slate-300">
                {dossier?.project?.stage || activeProject?.status || "Execution"}
              </span>
            </div>
          </div>

          <Progress value={progressPct} className="h-2 bg-white/10" />

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
            <div>
              <span className="text-slate-300 block">Snags Resolved</span>
              <span className="font-bold font-mono">{dossier?.snags?.resolutionRatePercent ?? 100}%</span>
            </div>
            <div>
              <span className="text-slate-300 block">Open Bills</span>
              <span className="font-bold font-mono">{openInvoices.length + openRaBills.length}</span>
            </div>
            <div>
              <span className="text-slate-300 block">Collected</span>
              <span className="font-bold font-mono">
                {dossier?.commercialSummary?.collectionPercentage ?? 0}%
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Quick Client Action Strip */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          onClick={() => setRfiModalOpen(true)}
          className="h-11 rounded-xl text-xs font-semibold gap-1.5"
        >
          <HelpCircle className="w-4 h-4 text-sky-500" /> Ask Site / Raise RFI
        </Button>
        <Button
          onClick={() => {
            const firstInv = openInvoices[0];
            const firstRa = openRaBills[0];
            setPayForm({
              invoiceId: firstInv ? String(firstInv.id) : "",
              raBillId: firstRa ? String(firstRa.id) : "",
              paidAmount: firstInv
                ? String(firstInv.totalWithTax)
                : firstRa
                  ? String(firstRa.netBillableAmount)
                  : "",
              paymentReference: "",
              remarks: "",
            });
            setPayModalOpen(true);
          }}
          className="h-11 rounded-xl text-xs font-semibold gap-1.5 bg-sky-600 hover:bg-sky-700 text-white"
        >
          <CreditCard className="w-4 h-4" /> Log Payment Advice
        </Button>
      </div>

      {/* Pending Finish Approvals */}
      {pendingFinishes.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Material Finishes Awaiting Your Sign-Off ({pendingFinishes.length})
          </h3>
          {pendingFinishes.map((f: any) => (
            <Card key={f.id} className="rounded-xl border-amber-300/60 bg-amber-50/20 dark:bg-amber-950/20">
              <CardContent className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-xs">{f.materialName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {f.brand || "Selected Spec"} • {f.areaLocation || "Interior Zone"}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {f.category || "Finish"}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 h-9 rounded-xl text-xs"
                    disabled={finishActionMutation.isPending}
                    onClick={() => finishActionMutation.mutate({ id: f.id, action: "sample_requested" })}
                  >
                    Request Sample
                  </Button>
                  <Button
                    size="sm"
                    className="flex-1 h-9 rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                    disabled={finishActionMutation.isPending}
                    onClick={() => finishActionMutation.mutate({ id: f.id, action: "approved" })}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve Finish
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Open Client Invoices & RA Bills */}
      {(openInvoices.length > 0 || openRaBills.length > 0) && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5 text-emerald-500" />
            Billing & Statements
          </h3>
          <div className="space-y-2">
            {openInvoices.map((inv: any) => (
              <Card key={`inv-${inv.id}`} className="rounded-xl border-border/80">
                <CardContent className="p-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold">{inv.invoiceNumber}</p>
                    <p className="text-[11px] text-muted-foreground capitalize">
                      Invoice • {inv.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold">{INR(inv.totalWithTax)}</span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 rounded-lg text-xs"
                      onClick={() => {
                        setPayForm({
                          invoiceId: String(inv.id),
                          raBillId: inv.raBillId ? String(inv.raBillId) : "",
                          paidAmount: String(inv.totalWithTax),
                          paymentReference: "",
                          remarks: "",
                        });
                        setPayModalOpen(true);
                      }}
                    >
                      Pay
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* DLP Defects Ready for Client Verification */}
      {rectifiedDlp.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Rectified Snags Ready to Close ({rectifiedDlp.length})
          </h3>
          {rectifiedDlp.map((d: any) => (
            <Card key={d.id} className="rounded-xl border-emerald-300/60">
              <CardContent className="p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-xs truncate">
                    {d.defectNumber}: {d.title}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {d.rectificationNotes || "Rectified by site team"}
                  </p>
                </div>
                <Button
                  size="sm"
                  className="h-8 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs shrink-0"
                  disabled={dlpVerifyMutation.isPending}
                  onClick={() => dlpVerifyMutation.mutate(d.id)}
                >
                  Verify Close
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Live Site Photo Gallery */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-sky-500" />
            Site Photo Feed ({photos.length})
          </h3>
          <Link
            href={`/projects/${projectId}?tab=client-portal`}
            className="text-xs font-semibold text-primary flex items-center gap-0.5"
          >
            Full Portal <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {photos.length === 0 ? (
          <Card className="rounded-xl border-dashed">
            <CardContent className="p-4 text-center text-xs text-muted-foreground">
              Approved site progress photos will appear here once logged in DPRs.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {photos.slice(0, 6).map((p: any, i: number) => {
              const rawUrl = p.url || p;
              return (
                <button
                  key={`${rawUrl}-${i}`}
                  type="button"
                  onClick={() => {
                    void downloadAuthenticated(rawUrl, { openInTab: true }).catch((err: any) =>
                      toast({
                        variant: "destructive",
                        title: "Unable to open photo",
                        description: err?.message || "Please try again.",
                      })
                    );
                  }}
                  className="aspect-square rounded-xl overflow-hidden border bg-muted text-left"
                >
                  <ResolvedImage
                    src={rawUrl}
                    alt={p.caption || `Site Update ${i + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent RFI Q&A */}
      {rfis.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Recent Project RFIs ({rfis.length})
          </h3>
          {rfis.slice(0, 3).map((r: any) => (
            <Card key={r.id} className="rounded-xl border-border/80">
              <CardContent className="p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold">{r.rfiNumber || `RFI-${r.id}`}</span>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {r.status}
                  </Badge>
                </div>
                <p className="font-semibold text-xs">{r.subject}</p>
                <RichTextViewer content={r.question} />
                {r.response && (
                  <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      Team Response:
                    </span>
                    <RichTextViewer content={r.response} />
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Ask RFI Modal */}
      <Dialog open={rfiModalOpen} onOpenChange={setRfiModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-sky-500" /> Ask Site / Raise Client RFI
            </DialogTitle>
            <DialogDescription className="text-xs">
              Send a design or material clarification request to the Project Manager.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Subject</Label>
              <Input
                value={rfiSubject}
                onChange={(e) => setRfiSubject(e.target.value)}
                placeholder="e.g. Lobby ceiling cove lighting detail"
                className="h-10 rounded-xl text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Details</Label>
              <RichNoteEditor
                value={rfiQuestionHtml}
                onChange={setRfiQuestionHtml}
                showTagChips={false}
                showPhotoButton={false}
                placeholder="Describe your question or specification note..."
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRfiModalOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleSubmitRfi} className="rounded-xl font-semibold">
              Submit RFI
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment Advice Modal */}
      <Dialog open={payModalOpen} onOpenChange={setPayModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Submit Payment Advice</DialogTitle>
            <DialogDescription className="text-xs">
              Record Bank Transfer / Wire / Cheque details for invoice settlement.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Amount Paid ({getCurrencySymbol()})</Label>
              <Input
                type="number"
                value={payForm.paidAmount}
                onChange={(e) => setPayForm((p) => ({ ...p, paidAmount: e.target.value }))}
                className="h-10 rounded-xl text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Transfer / Cheque Reference</Label>
              <Input
                value={payForm.paymentReference}
                onChange={(e) => setPayForm((p) => ({ ...p, paymentReference: e.target.value }))}
                placeholder="e.g. TXN-REF-884210"
                className="h-10 rounded-xl text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Remarks</Label>
              <Input
                value={payForm.remarks}
                onChange={(e) => setPayForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Optional note for accounts"
                className="h-10 rounded-xl text-sm"
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayModalOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={handleSubmitPaymentAdvice} className="rounded-xl font-semibold">
              Submit Payment Advice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
