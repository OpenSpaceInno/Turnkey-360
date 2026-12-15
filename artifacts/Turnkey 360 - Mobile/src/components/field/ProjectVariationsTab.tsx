import { formatMoney, formatCurrencyExact, getCurrencySymbol } from "@/lib/currency";
import { getListBudgetItemsQueryKey, getGetProjectQueryKey } from "@workspace/api-client-react";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import {
  Scale,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  FileText,
  Banknote,
  Calendar,
  Send,
  UserCheck,
  CheckCheck,
  XCircle,
} from "lucide-react";

interface VoItemInput {
  description: string;
  itemType: "addition" | "omission" | "substitution";
  quantity: number;
  unit: string;
  unitRate: number;
  remarks: string;
}

interface ProjectVariationsTabProps {
  projectId: number;
  canManage?: boolean;
}

export function ProjectVariationsTab({ projectId, canManage = true }: ProjectVariationsTabProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [clientApproveOpen, setClientApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [selectedVo, setSelectedVo] = useState<any | null>(null);
  const [clientNameInput, setClientNameInput] = useState("");
  const [clientRemarksInput, setClientRemarksInput] = useState("");
  const [rejectReasonInput, setRejectReasonInput] = useState("");

  // New VO Form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState<string>("client_request");
  const [daysExtension, setDaysExtension] = useState<number>(0);
  const [scopeAdjustment, setScopeAdjustment] = useState("");
  const [items, setItems] = useState<VoItemInput[]>([
    {
      description: "",
      itemType: "addition",
      quantity: 1,
      unit: "Nos",
      unitRate: 0,
      remarks: "",
    },
  ]);

  // Fetch VOs for this project
  const { data: variationOrders = [], isLoading, isError: isVosError, error: vosError, refetch: refetchVos } = useQuery<any[]>({
    queryKey: ["variation-orders", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/variation-orders?projectId=${projectId}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely(res);
    },
    enabled: !!projectId,
  });

  // Calculate live preview total for the form
  const formTotalAmount = useMemo(() => {
    return items.reduce((acc, it) => {
      const isOmission = it.itemType === "omission";
      const amount = (isOmission ? -1 : 1) * Math.abs((it.quantity || 0) * (it.unitRate || 0));
      return acc + amount;
    }, 0);
  }, [items]);

  // Summary Metrics
  const metrics = useMemo(() => {
    let approvedValue = 0;
    let pendingCount = 0;
    let totalDaysExtension = 0;

    for (const vo of variationOrders) {
      if (vo.status === "client_approved") {
        approvedValue += Number(vo.totalAmount || 0);
        totalDaysExtension += Number(vo.daysExtension || 0);
      } else if (vo.status === "submitted" || vo.status === "pm_approved") {
        pendingCount++;
      }
    }

    return {
      totalCount: variationOrders.length,
      approvedValue,
      pendingCount,
      totalDaysExtension,
    };
  }, [variationOrders]);

  // Mutation: Create VO
  const createMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/variation-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Failed to create variation order");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["variation-orders", projectId] });
      toast({
        title: "Variation Order Drafted",
        description: `${data.voNumber} created successfully.`,
      });
      setCreateOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast({
        title: "Error",
        description: err.message || "Failed to create variation order",
        variant: "destructive",
      });
    },
  });

  // Mutation: Submit
  const submitMutation = useMutation({
    mutationFn: async (voId: number) => {
      const res = await fetch(`/api/variation-orders/${voId}/submit`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to submit variation order");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["variation-orders", projectId] });
      toast({
        title: "Submitted for PM Review",
        description: `${data.voNumber} is now pending PM sign-off.`,
      });
    },
  });

  // Mutation: PM Approve
  const pmApproveMutation = useMutation({
    mutationFn: async (voId: number) => {
      const res = await fetch(`/api/variation-orders/${voId}/pm-approve`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to approve variation order");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["variation-orders", projectId] });
      toast({
        title: "PM Approved",
        description: `${data.voNumber} endorsed and ready for client sign-off.`,
      });
    },
  });

  // Mutation: Client Approve
  const clientApproveMutation = useMutation({
    mutationFn: async ({ voId, clientName, clientRemarks }: any) => {
      const res = await fetch(`/api/variation-orders/${voId}/client-approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          clientApprovedByName: clientName,
          clientRemarks,
        }),
      });
      if (!res.ok) throw new Error("Failed to record client approval");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["variation-orders", projectId] });
      queryClient.invalidateQueries({ queryKey: getListBudgetItemsQueryKey(projectId) });
      queryClient.invalidateQueries({ queryKey: getGetProjectQueryKey(projectId) });
      toast({
        title: "Client Approved & Budget Updated",
        description: `${data.voNumber} approved. Added ${formatMoney(Number(data.totalAmount))} to contract scope.`,
      });
      setClientApproveOpen(false);
      setSelectedVo(null);
    },
  });

  // Mutation: Reject
  const rejectMutation = useMutation({
    mutationFn: async ({ voId, rejectionReason }: any) => {
      const res = await fetch(`/api/variation-orders/${voId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ rejectionReason }),
      });
      if (!res.ok) throw new Error("Failed to reject variation order");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["variation-orders", projectId] });
      toast({
        title: "Variation Order Rejected",
        description: `${data.voNumber} marked as rejected.`,
        variant: "destructive",
      });
      setRejectOpen(false);
      setSelectedVo(null);
    },
  });

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setReason("client_request");
    setDaysExtension(0);
    setScopeAdjustment("");
    setItems([
      {
        description: "",
        itemType: "addition",
        quantity: 1,
        unit: "Nos",
        unitRate: 0,
        remarks: "",
      },
    ]);
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        description: "",
        itemType: "addition",
        quantity: 1,
        unit: "Nos",
        unitRate: 0,
        remarks: "",
      },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, field: keyof VoItemInput, value: any) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        return { ...item, [field]: value };
      })
    );
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast({ title: "Title is required", variant: "destructive" });
      return;
    }
    createMutation.mutate({
      projectId,
      title,
      description,
      reason,
      daysExtension: Number(daysExtension) || 0,
      scopeAdjustment,
      items,
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "draft":
        return <Badge variant="outline" className="bg-slate-100 text-slate-700">Draft</Badge>;
      case "submitted":
        return <Badge variant="outline" className="bg-amber-100 text-amber-800 border-amber-300">Pending PM Review</Badge>;
      case "pm_approved":
        return <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-300">PM Approved • Client Review</Badge>;
      case "client_approved":
        return <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold">Client Certified</Badge>;
      case "rejected":
        return <Badge variant="outline" className="bg-red-100 text-red-800 border-red-300">Rejected</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {isVosError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{formatFriendlyErrorMessage(vosError, "Unable to load variation orders right now.")}</span>
          <Button size="sm" variant="outline" onClick={() => refetchVos()}>Retry</Button>
        </div>
      )}
      {/* ── Metric Summary Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Total Variations</span>
              <Scale className="w-4 h-4 text-primary" />
            </div>
            <div className="text-2xl font-bold font-mono">{metrics.totalCount}</div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Recorded scope changes</p>
          </CardContent>
        </Card>

        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Approved Value</span>
              <Banknote className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold font-mono text-emerald-600">
              {formatMoney(metrics.approvedValue)}
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Added to contract baseline</p>
          </CardContent>
        </Card>

        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Pending Review</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold font-mono text-amber-600">{metrics.pendingCount}</div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Awaiting sign-off</p>
          </CardContent>
        </Card>

        <Card className="rounded-xl border shadow-2xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-semibold uppercase tracking-wider">Time Extension</span>
              <Calendar className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-2xl font-bold font-mono text-blue-600">
              +{metrics.totalDaysExtension} Days
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Authorized schedule shift</p>
          </CardContent>
        </Card>
      </div>

      {/* ── Section Header + New VO Button ── */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            <Scale className="w-5 h-5 text-primary" />
            Variation Orders (Change Orders)
          </h3>
          <p className="text-xs text-muted-foreground">
            Commercial management for client additions, omissions, and site condition deviations.
          </p>
        </div>

        {canManage && (
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5 font-bold shadow-2xs">
                <Plus className="w-4 h-4" /> New Variation Order
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl">
              <form onSubmit={handleCreateSubmit}>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <Scale className="w-5 h-5 text-primary" />
                    Raise Variation Order (VO)
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Document scope additions or omissions. Client approval will automatically expand project budget and billing scope.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Variation Title *</Label>
                      <Input
                        placeholder="e.g. Additional Acoustic Paneling in Executive Boardroom"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="text-xs"
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Change Reason</Label>
                      <Select value={reason} onValueChange={setReason}>
                        <SelectTrigger className="text-xs">
                          <SelectValue placeholder="Select reason" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="client_request">Client Request / Scope Expansion</SelectItem>
                          <SelectItem value="site_condition">Unforeseen Site Condition</SelectItem>
                          <SelectItem value="design_change">Architectural / MEP Design Change</SelectItem>
                          <SelectItem value="statutory">Statutory / Regulatory Requirement</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Detailed Description & Justification</Label>
                    <Textarea
                      placeholder="Explain what prompted this variation and why it falls outside the original contract scope..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Schedule Extension (Calendar Days)</Label>
                      <Input
                        type="number"
                        min="0"
                        value={daysExtension}
                        onChange={(e) => setDaysExtension(Number(e.target.value))}
                        className="text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Scope Adjustment Note</Label>
                      <Input
                        placeholder="e.g. Extends milestone #3 handover"
                        value={scopeAdjustment}
                        onChange={(e) => setScopeAdjustment(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  {/* Line Items Table */}
                  <div className="space-y-2 pt-2 border-t">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold text-foreground">
                        Variation Line Items & Commercials
                      </Label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddItem}
                        className="h-7 text-xs gap-1 border-dashed"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Item
                      </Button>
                    </div>

                    <div className="space-y-2">
                      {items.map((it, idx) => {
                        const isOmission = it.itemType === "omission";
                        const itemTotal = (isOmission ? -1 : 1) * Math.abs((it.quantity || 0) * (it.unitRate || 0));
                        return (
                          <div
                            key={idx}
                            className={`p-3 rounded-xl border text-xs space-y-2 ${
                              isOmission ? "bg-red-50/50 border-red-200" : "bg-muted/30"
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <Input
                                placeholder="Item description (e.g. Acoustic Fabric Panel 1200x600)"
                                value={it.description}
                                onChange={(e) => handleItemChange(idx, "description", e.target.value)}
                                className="text-xs flex-1"
                                required
                              />
                              <Select
                                value={it.itemType}
                                onValueChange={(v: any) => handleItemChange(idx, "itemType", v)}
                              >
                                <SelectTrigger className="w-28 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="addition">Addition (+)</SelectItem>
                                  <SelectItem value="omission">Omission (-)</SelectItem>
                                  <SelectItem value="substitution">Substitution</SelectItem>
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRemoveItem(idx)}
                                disabled={items.length <= 1}
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-red-600 disabled:opacity-30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>

                            <div className="grid grid-cols-4 gap-2">
                              <div>
                                <Label className="text-[10px] text-muted-foreground">Quantity</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={it.quantity}
                                  onChange={(e) => handleItemChange(idx, "quantity", Number(e.target.value))}
                                  className="text-xs h-8 text-right"
                                  required
                                />
                              </div>
                              <div>
                                <Label className="text-[10px] text-muted-foreground">Unit</Label>
                                <Input
                                  value={it.unit}
                                  onChange={(e) => handleItemChange(idx, "unit", e.target.value)}
                                  className="text-xs h-8"
                                  required
                                />
                              </div>
                              <div>
                                <Label className="text-[10px] text-muted-foreground">Unit Rate ({getCurrencySymbol()})</Label>
                                <Input
                                  type="number"
                                  step="0.01"
                                  value={it.unitRate}
                                  onChange={(e) => handleItemChange(idx, "unitRate", Number(e.target.value))}
                                  className="text-xs h-8 text-right"
                                  required
                                />
                              </div>
                              <div>
                                <Label className="text-[10px] text-muted-foreground">Amount ({getCurrencySymbol()})</Label>
                                <div className={`text-xs font-mono font-bold pt-2 text-right ${isOmission ? "text-red-600" : "text-foreground"}`}>
                                  {formatCurrencyExact(itemTotal)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex justify-between items-center p-3 bg-primary/5 rounded-xl border border-primary/20 mt-2">
                      <span className="text-xs font-bold text-foreground">Estimated Total Variation Value</span>
                      <span className="text-base font-bold font-mono text-primary">
                        {formatCurrencyExact(formTotalAmount)}
                      </span>
                    </div>
                  </div>
                </div>

                <DialogFooter className="gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={createMutation.isPending} className="font-bold">
                    {createMutation.isPending ? "Drafting..." : "Create Variation Order"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* ── VO Cards List ── */}
      {isLoading ? (
        <div className="p-8 text-center text-sm text-muted-foreground">Loading variation orders...</div>
      ) : variationOrders.length === 0 ? (
        <Card className="rounded-2xl border-dashed">
          <CardContent className="p-12 text-center space-y-3">
            <Scale className="w-10 h-10 text-muted-foreground mx-auto opacity-50" />
            <h4 className="text-sm font-bold text-foreground">No Variation Orders Yet</h4>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              All work on this project is currently aligned with the original contract scope. Raise a VO if the client requests new items or site conditions require extra work.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {variationOrders.map((vo) => (
            <Card key={vo.id} className="rounded-xl border shadow-2xs overflow-hidden">
              <CardHeader className="p-4 pb-3 bg-muted/20 border-b">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-bold text-sm text-foreground">{vo.voNumber}</span>
                    {getStatusBadge(vo.status)}
                    <span className="text-xs text-muted-foreground capitalize">
                      • {vo.reason?.replace("_", " ")}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold font-mono text-foreground">
                      {formatMoney(Number(vo.totalAmount || 0))}
                    </span>
                    {Number(vo.daysExtension || 0) > 0 && (
                      <Badge variant="secondary" className="text-[10px]">
                        +{vo.daysExtension}d
                      </Badge>
                    )}
                  </div>
                </div>
                <CardTitle className="text-sm font-bold mt-1 text-foreground">{vo.title}</CardTitle>
                {vo.description && (
                  <CardDescription className="text-xs line-clamp-2 mt-0.5">
                    {vo.description}
                  </CardDescription>
                )}
              </CardHeader>

              <CardContent className="p-4 space-y-3">
                {/* Items preview table */}
                {vo.items && vo.items.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-muted-foreground text-[11px]">
                          <th className="text-left pb-1.5 font-medium">Item Description</th>
                          <th className="text-center pb-1.5 font-medium">Type</th>
                          <th className="text-right pb-1.5 font-medium">Qty</th>
                          <th className="text-right pb-1.5 font-medium">Rate</th>
                          <th className="text-right pb-1.5 font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {vo.items.map((it: any) => (
                          <tr key={it.id} className="text-foreground">
                            <td className="py-1.5 pr-2">{it.description}</td>
                            <td className="py-1.5 px-2 text-center capitalize text-muted-foreground">
                              {it.itemType}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {it.quantity} {it.unit}
                            </td>
                            <td className="py-1.5 px-2 text-right font-mono">
                              {formatMoney(it.unitRate)}
                            </td>
                            <td className={`py-1.5 pl-2 text-right font-mono font-semibold ${
                              it.itemType === "omission" ? "text-red-600" : "text-foreground"
                            }`}>
                              {formatMoney(it.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Audit trail / Sign-off summary */}
                <div className="flex flex-wrap items-center justify-between pt-2 border-t text-[11px] text-muted-foreground gap-2">
                  <div>
                    Drafted {new Date(vo.createdAt).toLocaleDateString()} by {vo.creatorName || "Project Team"}
                    {vo.clientApprovedByName && (
                      <span className="text-emerald-700 font-semibold ml-2">
                        • Certified by {vo.clientApprovedByName}
                      </span>
                    )}
                  </div>

                  {/* Workflow Action Buttons */}
                  {canManage && (
                    <div className="flex items-center gap-2">
                      {vo.status === "draft" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => submitMutation.mutate(vo.id)}
                          disabled={submitMutation.isPending}
                          className="h-7 text-xs gap-1 border-primary/30 text-primary hover:bg-primary/5"
                        >
                          <Send className="w-3 h-3" /> Submit to PM
                        </Button>
                      )}

                      {vo.status === "submitted" && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => pmApproveMutation.mutate(vo.id)}
                            disabled={pmApproveMutation.isPending}
                            className="h-7 text-xs gap-1 border-blue-300 text-blue-700 hover:bg-blue-50"
                          >
                            <UserCheck className="w-3 h-3" /> PM Endorse
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setSelectedVo(vo);
                              setRejectOpen(true);
                            }}
                            className="h-7 text-xs text-red-600 hover:bg-red-50"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </Button>
                        </>
                      )}

                      {vo.status === "pm_approved" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => {
                              setSelectedVo(vo);
                              setClientNameInput("Client Project Authority");
                              setClientRemarksInput("");
                              setClientApproveOpen(true);
                            }}
                            className="h-7 text-xs gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                          >
                            <CheckCheck className="w-3 h-3" /> Client Certification
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setSelectedVo(vo);
                              setRejectOpen(true);
                            }}
                            className="h-7 text-xs text-red-600 hover:bg-red-50"
                          >
                            <XCircle className="w-3 h-3" /> Reject
                          </Button>
                        </>
                      )}

                      {vo.status === "client_approved" && (
                        <span className="text-emerald-700 text-xs font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Budget & Billing Scope Updated
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* ── Client Approval Dialog ── */}
      <Dialog open={clientApproveOpen} onOpenChange={setClientApproveOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-700">
              <CheckCheck className="w-5 h-5" /> Record Client Sign-off
            </DialogTitle>
            <DialogDescription className="text-xs">
              This action formalizes {selectedVo?.voNumber} and legally expands project contract value by {formatMoney(Number(selectedVo?.totalAmount || 0))}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Client Representative Name *</Label>
              <Input
                value={clientNameInput}
                onChange={(e) => setClientNameInput(e.target.value)}
                placeholder="e.g. Vikram Singhania (VP Projects, Client Corp)"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Approval Remarks / Ref Letter</Label>
              <Textarea
                value={clientRemarksInput}
                onChange={(e) => setClientRemarksInput(e.target.value)}
                placeholder="e.g. Approved via email dated 16 Nov 2026. Ref letter #CL-VO-44."
                rows={2}
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setClientApproveOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (selectedVo) {
                  clientApproveMutation.mutate({
                    voId: selectedVo.id,
                    clientName: clientNameInput,
                    clientRemarks: clientRemarksInput,
                  });
                }
              }}
              disabled={clientApproveMutation.isPending}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {clientApproveMutation.isPending ? "Certifying..." : "Confirm Client Certification"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Rejection Dialog ── */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <XCircle className="w-5 h-5" /> Reject Variation Order
            </DialogTitle>
            <DialogDescription className="text-xs">
              State the commercial or contractual grounds for declining {selectedVo?.voNumber}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Reason for Rejection *</Label>
              <Textarea
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                placeholder="e.g. Included in original lump-sum scope under item 4.2."
                rows={3}
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (selectedVo) {
                  rejectMutation.mutate({
                    voId: selectedVo.id,
                    rejectionReason: rejectReasonInput,
                  });
                }
              }}
              disabled={rejectMutation.isPending}
              className="font-bold"
            >
              {rejectMutation.isPending ? "Rejecting..." : "Confirm Rejection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
