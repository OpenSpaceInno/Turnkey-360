import { useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatFriendlyErrorMessage, parseJsonResponseSafely } from "@/lib/authFetch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { useListProjects, useGetCurrentUser } from "@workspace/api-client-react";
import { offlineFetch } from "@/lib/offlineQueue";
import { uploadFileToServer } from "@/lib/uploadFile";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { Banknote, Camera, Upload, Trash2, Receipt } from "lucide-react";

interface QuickExpenseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: number;
}

export function QuickExpenseDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: QuickExpenseDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { terminology, fieldOps } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const expenseCategories = fieldOps.expenseCategories;
  const { data: user } = useGetCurrentUser();
  const { data: projects } = useListProjects();

  const [projectId, setProjectId] = useState<number>(defaultProjectId || 0);
  const [budgetItemId, setBudgetItemId] = useState<string>("");
  const [amount, setAmount] = useState("");

  const { data: costHeads = [] } = useQuery<Array<{ id: number; costCode: string; description: string }>>({
    queryKey: ["project_cost_heads", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/projects/${projectId}/cost-heads`, { credentials: "include" });
      if (!res.ok) return [];
      const data = await parseJsonResponseSafely(res);
      return Array.isArray(data) ? data : [];
    },
    enabled: open && projectId > 0,
  });
  const [category, setCategory] = useState(() => expenseCategories[0]?.id || "consumables");

  useEffect(() => {
    if (expenseCategories.length > 0 && !expenseCategories.some((c) => c.id === category)) {
      setCategory(expenseCategories[0]!.id);
    }
  }, [expenseCategories, category]);
  const [billNumber, setBillNumber] = useState("");
  const [vendorOrShopName, setVendorOrShopName] = useState("");
  const [paymentMode, setPaymentMode] = useState<"advance_request" | "reimbursement" | "petty_cash">("advance_request");
  const [notes, setNotes] = useState("");
  const [receiptPhoto, setReceiptPhoto] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (defaultProjectId) {
      setProjectId(defaultProjectId);
    } else if (projects && projects.length > 0) {
      const assigned = projects.find((p: any) =>
        p.isAssigned ||
        (user && (
          Number(p.siteEngineerId) === Number(user.id) ||
          p.siteEngineer?.id === Number(user.id) ||
          Number(p.projectManagerId) === Number(user.id) ||
          Number(p.siteSupervisorId) === Number(user.id)
        ))
      );
      if (assigned) {
        setProjectId(assigned.id);
      } else if (!projectId) {
        setProjectId(projects[0].id);
      }
    }
  }, [defaultProjectId, projects, user, open]);

  const handleCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadFileToServer(file);
      setReceiptPhoto(uploaded.url);
      toast({ title: "Receipt Image Attached", description: uploaded.name });
    } catch (err: any) {
      toast({
        title: "Receipt upload failed",
        description: err?.message || "Could not upload receipt image",
        variant: "destructive",
      });
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      toast({ title: "Please select a project", variant: "destructive" });
      return;
    }
    const numAmount = parseFloat(amount);
    if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
      toast({
        title: "Valid amount required",
        description: "Please enter a valid positive expense amount.",
        variant: "destructive",
      });
      return;
    }

    const desc = notes.trim() || `${category.replace(/_/g, " ")} ${siteLabel.toLowerCase()} expense`;

    setIsSubmitting(true);
    try {
      const payload = {
        projectId: Number(projectId),
        amount: numAmount,
        category,
        paymentMode,
        vendorOrShopName: vendorOrShopName.trim() || undefined,
        description: desc,
        billReferenceNumber: billNumber.trim() || `VCH-${Date.now().toString().slice(-4)}`,
        notes: notes.trim() || undefined,
        receiptUrl: receiptPhoto || undefined,
        budgetItemId: budgetItemId ? Number(budgetItemId) : undefined,
      };
      const result = await offlineFetch("/api/expenses/quick-voucher", {
        method: "POST",
        body: payload,
        label: `Expense Request ${formatMoney(numAmount)}`,
      });

      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Failed to submit expense request");
      }

      if (result.queued) {
        toast({
          title: "Saved Offline",
          description: `${formatMoney(numAmount)} expense request queued for automatic sync.`,
        });
      } else {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["/api/expenses"] }),
          queryClient.invalidateQueries({ queryKey: ["my_site_expenses"] }),
          queryClient.invalidateQueries({ queryKey: ["approvals_summary"] }),
          queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] }),
          queryClient.invalidateQueries({ queryKey: ["/api/dashboard/summary"] }),
          queryClient.invalidateQueries({
            predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/projects"),
          }),
          queryClient.invalidateQueries({ queryKey: ["dpr_today"] }),
          queryClient.invalidateQueries({ queryKey: ["attendance_today"] }),
        ]);

        toast({
          title: "Expense Request Submitted",
          description: `${formatMoney(numAmount)} sent for Project Manager & Accounts approval.`,
        });
      }

      onOpenChange(false);
      setAmount("");
      setNotes("");
      setBillNumber("");
      setVendorOrShopName("");
      setReceiptPhoto(null);
    } catch (err: any) {
      toast({
        title: "Submission Failed",
        description: formatFriendlyErrorMessage(err, "Unable to submit expense request right now."),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden sm:rounded-2xl max-h-[90vh] flex flex-col">
        <div className="bg-amber-950 text-white p-4 shrink-0">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <Banknote className="w-4 h-4" />
            </span>
            <div>
              <DialogTitle className="text-base font-bold text-white">
                {siteLabel} Expense Request &amp; Claim
              </DialogTitle>
              <DialogDescription className="text-xs text-amber-200">
                Raise a site expense advance, petty cash voucher, or reimbursement request
              </DialogDescription>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Project Float</Label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border text-xs font-medium bg-background"
            >
              {(projects || []).map((p) => {
                const isAssigned = (p as any).isAssigned || (user && (
                  Number((p as any).siteEngineerId) === Number(user.id) ||
                  (p as any).siteEngineer?.id === Number(user.id)
                ));
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} {isAssigned ? "★ (Assigned Site)" : ""}
                  </option>
                );
              })}
            </select>
          </div>

          {costHeads.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{terminology.boqLabel || "BOQ"} / Cost Head (Optional)</Label>
              <select
                value={budgetItemId}
                onChange={(e) => setBudgetItemId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border text-xs font-medium bg-background"
              >
                <option value="">General {siteLabel} Float</option>
                {costHeads.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.costCode} — {c.description}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Expense Amount ({getCurrencySymbol()}) *</Label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-xs font-bold text-muted-foreground">{getCurrencySymbol()}</span>
              <Input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="pl-7 h-10 text-base font-mono font-bold"
                required
              />
            </div>
          </div>

          {/* Quick Categories */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Expense Type</Label>
            <div className="grid grid-cols-2 gap-1.5">
              {expenseCategories.map((cat) => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-left border transition-all ${
                    category === cat.id
                      ? "bg-amber-500/10 border-amber-500 text-amber-800 dark:text-amber-300 font-bold"
                      : "bg-muted/40 border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Request / Payment Mode</Label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "advance_request", label: "Advance Request" },
                { id: "reimbursement", label: "Reimbursement" },
                { id: "petty_cash", label: "Petty Cash" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMode(m.id as any)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-all ${
                    paymentMode === m.id
                      ? "bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-300 font-bold"
                      : "bg-muted/40 border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Vendor / Payee (Optional)</Label>
              <Input
                placeholder="e.g. Hardware / Courier / Lab"
                value={vendorOrShopName}
                onChange={(e) => setVendorOrShopName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Bill / Voucher # (Optional)</Label>
              <Input
                placeholder="e.g. INV-9042 or Estimate"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Description / Purpose</Label>
            <Textarea
              rows={2}
              placeholder="e.g. Bought 2 bags rapid-set cement and sand paper for urgent handover."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="text-xs"
            />
          </div>

          {/* Receipt Photo */}
          <div className="space-y-1.5">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={cameraInputRef}
              onChange={handleCapture}
              className="hidden"
            />
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handleCapture}
              className="hidden"
            />
            {receiptPhoto ? (
              <div className="relative rounded-xl overflow-hidden border aspect-video bg-black/5 flex items-center justify-center">
                <ResolvedImage src={receiptPhoto} alt="Receipt" className="max-h-full object-contain" />
                <button
                  type="button"
                  onClick={() => setReceiptPhoto(null)}
                  className="absolute top-2 right-2 bg-rose-600 text-white rounded-full p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => cameraInputRef.current?.click()}
                  className="gap-1.5 text-xs h-10 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {uploadingPhoto ? "Uploading..." : "Take Receipt Photo"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-1.5 border-dashed text-xs h-10"
                >
                  <Upload className="w-3.5 h-3.5 text-primary" />
                  {uploadingPhoto ? "Uploading..." : "Upload Receipt"}
                </Button>
              </div>
            )}
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
            >
              {isSubmitting ? "Submitting..." : "Submit Expense Request"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

