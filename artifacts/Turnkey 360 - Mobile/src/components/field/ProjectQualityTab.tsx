import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FileCheck,
  Plus,
  AlertOctagon,
  Users,
  HardHat,
  Search,
  Filter,
  Camera,
  Layers,
  Clock,
  Sparkles,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";

interface ProjectQualityTabProps {
  projectId: number;
  projectStage?: string;
  canManage?: boolean;
}

export function ProjectQualityTab({
  projectId,
  projectStage = "execution",
  canManage = true,
}: ProjectQualityTabProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { presets } = useTenantConfig();
  const tradeOptions = presets?.trades?.length
    ? presets.trades
    : ["General", "Structural", "Electrical", "Plumbing", "Finishing", "Safety"];

  const [activeSubTab, setActiveSubTab] = useState<"itp" | "ncr" | "safety">("itp");
  const [tradeFilter, setTradeFilter] = useState<string>("all");

  // Inspection modal state
  const [inspectModalOpen, setInspectModalOpen] = useState(false);
  const [selectedChecklist, setSelectedChecklist] = useState<any | null>(null);
  const [inspectionStatus, setInspectionStatus] = useState<"passed" | "failed" | "waived">("passed");
  const [inspectionRemarks, setInspectionRemarks] = useState("");
  const [checkItemsState, setCheckItemsState] = useState<Array<{ item: string; pass: boolean }>>([]);

  // New NCR modal state
  const [ncrModalOpen, setNcrModalOpen] = useState(false);
  const [ncrTitle, setNcrTitle] = useState("");
  const [ncrTrade, setNcrTrade] = useState(() => tradeOptions[0] || "General");
  const [ncrSeverity, setNcrSeverity] = useState("minor");
  const [ncrCostImpact, setNcrCostImpact] = useState("0");
  const [ncrAttributedTo, setNcrAttributedTo] = useState("");
  const [ncrRca, setNcrRca] = useState("");
  const [ncrCapa, setNcrCapa] = useState("");

  // Review NCR state
  const [reviewNcrModalOpen, setReviewNcrModalOpen] = useState(false);
  const [selectedNcr, setSelectedNcr] = useState<any | null>(null);
  const [ncrNewStatus, setNcrNewStatus] = useState("closed");
  const [ncrReviewCapa, setNcrReviewCapa] = useState("");

  // Safety Talk modal state
  const [tbtModalOpen, setTbtModalOpen] = useState(false);
  const [tbtTopic, setTbtTopic] = useState("PPE & Fall Protection at Height");
  const [tbtAttendees, setTbtAttendees] = useState("18");
  const [tbtNotes, setTbtNotes] = useState("");

  // 1. Query Checklists
  const { data: checklists = [], isLoading: loadingChecklists, isError: isQualityError, error: qualityError, refetch: refetchChecklists } = useQuery<any[]>({
    queryKey: ["quality_checklists", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/checklists?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 2. Query Hold-Points Gate Status
  const { data: holdPointStatus } = useQuery<{
    canAdvance: boolean;
    totalHoldPoints: number;
    clearedHoldPoints: number;
    blockingItems: any[];
  }>({
    queryKey: ["quality_hold_points", projectId, projectStage],
    queryFn: async () => {
      const res = await fetch(`/api/quality/hold-points?projectId=${projectId}&stage=${projectStage}`, {
        credentials: "include",
      });
      return parseJsonResponseSafely(res);
    },
  });

  // 3. Query NCRs
  const { data: ncrs = [], isLoading: loadingNcrs } = useQuery<any[]>({
    queryKey: ["quality_ncrs", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/ncr?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // 4. Query Safety Briefings
  const { data: briefings = [], isLoading: loadingBriefings } = useQuery<any[]>({
    queryKey: ["safety_briefings", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/quality/safety-briefings?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Open Inspection dialog
  const handleOpenInspect = (item: any) => {
    setSelectedChecklist(item);
    setInspectionStatus(item.status === "failed" ? "failed" : "passed");
    setInspectionRemarks(item.remarks || "");

    let parsedItems: Array<{ item: string; pass: boolean }> = [];
    if (item.checkItems) {
      try {
        parsedItems = typeof item.checkItems === "string" ? JSON.parse(item.checkItems) : item.checkItems;
      } catch {}
    }
    setCheckItemsState(parsedItems);
    setInspectModalOpen(true);
  };

  // Submit Inspection Sign-Off
  const handleSubmitInspection = async () => {
    if (!selectedChecklist) return;
    try {
      const res = await fetch(`/api/quality/checklists/${selectedChecklist.id}/inspect`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          status: inspectionStatus,
          remarks: inspectionRemarks.trim() || undefined,
          checkItems: checkItemsState,
        }),
      });

      if (!res.ok) throw new Error("Failed to submit inspection sign-off");

      toast({
        title: `ITP Inspection Recorded: ${inspectionStatus.toUpperCase()}`,
        description: selectedChecklist.title,
      });

      queryClient.invalidateQueries({ queryKey: ["quality_checklists", projectId] });
      queryClient.invalidateQueries({ queryKey: ["quality_hold_points", projectId] });
      setInspectModalOpen(false);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  // Submit New NCR
  const handleCreateNcr = async () => {
    if (!ncrTitle.trim()) {
      toast({ title: "Title is required", variant: "destructive" });
      return;
    }

    try {
      const res = await fetch("/api/quality/ncr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          title: ncrTitle.trim(),
          trade: ncrTrade,
          severity: ncrSeverity,
          costImpact: Number(ncrCostImpact) || 0,
          attributedTo: ncrAttributedTo.trim() || undefined,
          rootCauseAnalysis: ncrRca.trim() || undefined,
          correctiveAction: ncrCapa.trim() || undefined,
        }),
      });

      if (!res.ok) throw new Error("Failed to raise NCR");

      toast({
        title: "Non-Conformance Report (NCR) Logged",
        description: `Cost attribution of ${formatMoney(Number(ncrCostImpact || 0))} assigned to ${ncrAttributedTo || ncrTrade}`,
      });

      queryClient.invalidateQueries({ queryKey: ["quality_ncrs", projectId] });
      setNcrModalOpen(false);
      setNcrTitle("");
      setNcrCostImpact("0");
      setNcrRca("");
      setNcrCapa("");
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  // Submit Review NCR
  const handleReviewNcr = async () => {
    if (!selectedNcr) return;
    try {
      const res = await fetch(`/api/quality/ncr/${selectedNcr.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          status: ncrNewStatus,
          correctiveAction: ncrReviewCapa.trim() || selectedNcr.correctiveAction,
        }),
      });

      if (!res.ok) throw new Error("Failed to update NCR");

      toast({ title: `NCR Updated to ${ncrNewStatus.toUpperCase()}` });
      queryClient.invalidateQueries({ queryKey: ["quality_ncrs", projectId] });
      setReviewNcrModalOpen(false);
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    }
  };

  // Submit Safety Talk
  const handleLogSafetyTalk = async () => {
    try {
      const res = await fetch("/api/quality/safety-briefings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          topic: tbtTopic,
          attendeeCount: Number(tbtAttendees) || 15,
          keyNotes: tbtNotes.trim() || undefined,
        }),
      });

      await parseJsonResponseSafely(res);

      toast({
        title: "Toolbox Talk (TBT) Briefing Logged",
        description: `${tbtAttendees} site personnel briefed on ${tbtTopic}`,
      });

      queryClient.invalidateQueries({ queryKey: ["safety_briefings", projectId] });
      setTbtModalOpen(false);
      setTbtNotes("");
    } catch (err: any) {
      toast({
        title: "Couldn't log safety talk",
        description: formatFriendlyErrorMessage(err, "Please check the fields and try again."),
        variant: "destructive",
      });
    }
  };

  // Filtered checklists
  const filteredChecklists = checklists.filter((c) => {
    if (tradeFilter === "all") return true;
    return c.trade?.toLowerCase() === tradeFilter.toLowerCase();
  });

  return (
    <div className="space-y-4">
      {isQualityError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{formatFriendlyErrorMessage(qualityError, "Unable to load quality inspection checklists right now.")}</span>
          <Button size="sm" variant="outline" onClick={() => refetchChecklists()}>Retry</Button>
        </div>
      )}
      {/* ── 1. Hold-Point Stage Gate Banner ── */}
      {holdPointStatus && (
        <Card
          className={`border ${
            holdPointStatus.canAdvance
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
              : "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
          }`}
        >
          <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`p-2.5 rounded-xl ${
                  holdPointStatus.canAdvance
                    ? "bg-emerald-500 text-white shadow-xs"
                    : "bg-amber-500 text-white shadow-xs animate-pulse"
                }`}
              >
                {holdPointStatus.canAdvance ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <AlertOctagon className="w-5 h-5" />
                )}
              </div>
              <div>
                <h4 className="font-bold text-sm">
                  {holdPointStatus.canAdvance
                    ? `Stage Quality Gate: CLEARED (${holdPointStatus.clearedHoldPoints}/${holdPointStatus.totalHoldPoints} Hold Points Passed)`
                    : `Mandatory Hold-Point Gate: ${holdPointStatus.blockingItems.length} Checkpoints Require Inspection`}
                </h4>
                <p className="text-xs opacity-90">
                  {holdPointStatus.canAdvance
                    ? "All critical structural, MEP, and waterproofing hold points are verified. Safe to advance stage."
                    : "Stage progression or pour authorization is locked until hold-point inspections pass."}
                </p>
              </div>
            </div>

            <Badge
              variant={holdPointStatus.canAdvance ? "default" : "destructive"}
              className="text-xs font-mono font-bold shrink-0"
            >
              {holdPointStatus.canAdvance ? "Stage Gate: Unlocked" : "Stage Gate: Hold Active"}
            </Badge>
          </CardContent>
        </Card>
      )}

      {/* ── 2. Quality Tabs Navigation ── */}
      <Tabs value={activeSubTab} onValueChange={(v) => setActiveSubTab(v as any)} className="w-full">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-2 border-b">
          <TabsList className="grid grid-cols-3 w-full sm:w-auto">
            <TabsTrigger value="itp" className="text-xs gap-1.5">
              <FileCheck className="w-3.5 h-3.5" />
              <span>ITP Checklists ({checklists.length})</span>
            </TabsTrigger>
            <TabsTrigger value="ncr" className="text-xs gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>NCR Register ({ncrs.length})</span>
            </TabsTrigger>
            <TabsTrigger value="safety" className="text-xs gap-1.5">
              <HardHat className="w-3.5 h-3.5" />
              <span>Toolbox Talks ({briefings.length})</span>
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {activeSubTab === "ncr" && canManage && (
              <Button
                size="sm"
                onClick={() => setNcrModalOpen(true)}
                className="h-8 text-xs font-semibold gap-1.5 bg-rose-600 hover:bg-rose-700 text-white"
              >
                <Plus className="w-3.5 h-3.5" /> Raise NCR
              </Button>
            )}
            {activeSubTab === "safety" && canManage && (
              <Button
                size="sm"
                onClick={() => setTbtModalOpen(true)}
                className="h-8 text-xs font-semibold gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
              >
                <HardHat className="w-3.5 h-3.5" /> Log Safety Talk
              </Button>
            )}
          </div>
        </div>

        {/* ── SubTab 1: ITP Checklists ── */}
        <TabsContent value="itp" className="space-y-3 pt-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="text-xs text-muted-foreground mr-1">Filter Trade:</span>
            {["all", ...tradeOptions].map((tr) => (
              <Button
                key={tr}
                size="sm"
                variant={tradeFilter === tr ? "default" : "outline"}
                className="h-7 text-xs px-2.5 rounded-lg"
                onClick={() => setTradeFilter(tr)}
              >
                {tr === "all" ? "All Trades" : tr}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredChecklists.map((item) => {
              const isPassed = item.status === "passed";
              const isFailed = item.status === "failed";
              let checkItemsArr: Array<{ item: string; pass: boolean }> = [];
              if (item.checkItems) {
                try {
                  checkItemsArr = typeof item.checkItems === "string" ? JSON.parse(item.checkItems) : item.checkItems;
                } catch {}
              }

              return (
                <Card
                  key={item.id}
                  className={`border transition-shadow hover:shadow-sm ${
                    item.isHoldPoint ? "border-l-4 border-l-amber-500" : ""
                  }`}
                >
                  <CardHeader className="p-4 pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge variant="outline" className="text-[10px] font-semibold">
                            {item.trade}
                          </Badge>
                          {item.isHoldPoint && (
                            <Badge className="text-[10px] bg-amber-500 text-white font-bold">
                              Hold Point Gate
                            </Badge>
                          )}
                          <Badge variant="secondary" className="text-[10px] capitalize">
                            {item.stage}
                          </Badge>
                        </div>
                        <CardTitle className="text-sm font-bold text-foreground pt-1">
                          {item.title}
                        </CardTitle>
                      </div>

                      <Badge
                        variant={isPassed ? "default" : isFailed ? "destructive" : "outline"}
                        className="text-xs capitalize font-bold shrink-0"
                      >
                        {item.status}
                      </Badge>
                    </div>
                  </CardHeader>

                  <CardContent className="p-4 pt-2 space-y-3">
                    {/* Checklist questions sample */}
                    <div className="space-y-1.5 p-2.5 rounded-lg bg-muted/40 text-xs">
                      {checkItemsArr.slice(0, 3).map((ci, idx) => (
                        <div key={idx} className="flex items-start gap-2">
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 mt-0.5 ${
                              ci.pass
                                ? "bg-emerald-500 text-white"
                                : "border border-muted-foreground/40 text-transparent"
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                          </div>
                          <span className={`text-[11px] leading-tight ${ci.pass ? "line-through opacity-70" : ""}`}>
                            {ci.item}
                          </span>
                        </div>
                      ))}
                      {checkItemsArr.length > 3 && (
                        <p className="text-[10px] text-muted-foreground italic pl-6">
                          +{checkItemsArr.length - 3} more quality parameters...
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <div className="text-muted-foreground">
                        {item.inspectedAt ? (
                          <span>
                            Verified by <strong className="text-foreground">{item.inspectorName || "Engineer"}</strong>
                          </span>
                        ) : (
                          <span className="italic">Inspection Pending</span>
                        )}
                      </div>

                      {canManage && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs font-semibold gap-1 text-primary border-primary/30 hover:bg-primary/5"
                          onClick={() => handleOpenInspect(item)}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Sign Off / Inspect
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {filteredChecklists.length === 0 && (
              <div className="col-span-full py-12 text-center text-muted-foreground border border-dashed rounded-xl">
                No ITP checklists found for this trade filter.
              </div>
            )}
          </div>
        </TabsContent>

        {/* ── SubTab 2: Non-Conformance Reports (NCR) ── */}
        <TabsContent value="ncr" className="space-y-3 pt-3">
          <div className="rounded-xl border bg-card overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-muted/50 text-muted-foreground border-b text-[11px] font-medium">
                <tr>
                  <th className="px-4 py-3">NCR #</th>
                  <th className="px-4 py-3">Defect Description</th>
                  <th className="px-4 py-3">Trade</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Attributed Vendor</th>
                  <th className="px-4 py-3">Cost Impact</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ncrs.map((ncr) => (
                  <tr key={ncr.id} className="hover:bg-accent/40 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-rose-600">{ncr.ncrNumber}</td>
                    <td className="px-4 py-3 max-w-[240px]">
                      <p className="font-semibold text-foreground truncate">{ncr.title}</p>
                      {ncr.correctiveAction && (
                        <p className="text-[10px] text-muted-foreground truncate">
                          CAPA: {ncr.correctiveAction}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">{ncr.trade}</td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          ncr.severity === "critical"
                            ? "destructive"
                            : ncr.severity === "major"
                            ? "default"
                            : "secondary"
                        }
                        className="text-[10px] capitalize"
                      >
                        {ncr.severity}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{ncr.attributedTo || "Site Ops"}</td>
                    <td className="px-4 py-3 font-mono font-bold text-rose-500">
                      {formatMoney(Number(ncr.costImpact))}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={ncr.status === "closed" ? "default" : "outline"}
                        className="text-[10px] capitalize"
                      >
                        {ncr.status.replace("_", " ")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-primary hover:bg-primary/10"
                          onClick={() => {
                            setSelectedNcr(ncr);
                            setNcrNewStatus(ncr.status === "open" ? "rectified" : "closed");
                            setNcrReviewCapa(ncr.correctiveAction || "");
                            setReviewNcrModalOpen(true);
                          }}
                        >
                          Review CAPA
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {ncrs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground border-dashed border-t">
                      No Non-Conformance Reports (NCR) raised. Zero critical defects!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* ── SubTab 3: Toolbox Talks (TBT Daily Safety) ── */}
        <TabsContent value="safety" className="space-y-3 pt-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {briefings.map((b) => (
              <Card key={b.id} className="border bg-card">
                <CardHeader className="p-3.5 pb-2">
                  <div className="flex items-center justify-between text-xs">
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {new Date(b.briefingDate).toLocaleDateString()}
                    </Badge>
                    <Badge className="bg-amber-600 text-white text-[10px] gap-1">
                      <Users className="w-3 h-3" /> {b.attendeeCount} Workers
                    </Badge>
                  </div>
                  <CardTitle className="text-sm font-bold pt-1">{b.topic}</CardTitle>
                </CardHeader>
                <CardContent className="p-3.5 pt-0 space-y-2 text-xs">
                  <p className="text-muted-foreground text-[11px]">{b.keyNotes}</p>
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground border-t pt-2">
                    <span>Conducted by: {b.conductedByName || "Site Supervisor"}</span>
                    <span className="text-emerald-600 font-bold">✓ Verified</span>
                  </div>
                </CardContent>
              </Card>
            ))}
            {briefings.length === 0 && (
              <div className="col-span-full py-12 text-center text-muted-foreground border border-dashed rounded-xl">
                No safety briefings logged yet for this project.
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* ── Inspect ITP Checklist Modal ── */}
      <Dialog open={inspectModalOpen} onOpenChange={setInspectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              ITP Checklist Inspection
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedChecklist?.title} ({selectedChecklist?.trade})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-2">
              <Label className="font-semibold">Quality Inspection Parameters:</Label>
              <div className="space-y-2 max-h-48 overflow-y-auto p-2 rounded-lg bg-muted/40 border">
                {checkItemsState.map((ci, idx) => (
                  <label
                    key={idx}
                    className="flex items-start gap-2 cursor-pointer hover:bg-muted/80 p-1.5 rounded transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={ci.pass}
                      onChange={(e) => {
                        const next = [...checkItemsState];
                        next[idx].pass = e.target.checked;
                        setCheckItemsState(next);
                      }}
                      className="mt-0.5 rounded border-muted-foreground"
                    />
                    <span className="text-xs leading-snug">{ci.item}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label>Inspection Status</Label>
              <Select value={inspectionStatus} onValueChange={(v) => setInspectionStatus(v as any)}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="passed" className="text-emerald-600 font-semibold">
                    Passed (Approved)
                  </SelectItem>
                  <SelectItem value="failed" className="text-rose-600 font-semibold">
                    Failed (Rework Required)
                  </SelectItem>
                  <SelectItem value="waived" className="text-amber-600">
                    Waived by Client PMC
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Inspector Notes / Observations</Label>
              <Textarea
                placeholder="Remarks on tolerance, material curing, or deviation..."
                value={inspectionRemarks}
                onChange={(e) => setInspectionRemarks(e.target.value)}
                className="text-xs min-h-[60px]"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setInspectModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmitInspection} className="font-bold">
              Confirm Inspection Sign-Off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Raise NCR Modal ── */}
      <Dialog open={ncrModalOpen} onOpenChange={setNcrModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-rose-600">
              <AlertTriangle className="w-5 h-5" />
              Raise Non-Conformance Report (NCR)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Formally register quality defect with cost and contractor accountability
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label>Defect Summary *</Label>
              <Input
                placeholder="e.g., Honeycombing in RCC column C4 & C5"
                value={ncrTitle}
                onChange={(e) => setNcrTitle(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Trade</Label>
                <Select value={ncrTrade} onValueChange={setNcrTrade}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {tradeOptions.map((tr) => (
                      <SelectItem key={tr} value={tr} className="text-xs">
                        {tr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label>Severity</Label>
                <Select value={ncrSeverity} onValueChange={setNcrSeverity}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minor" className="text-xs">Minor</SelectItem>
                    <SelectItem value="major" className="text-xs">Major</SelectItem>
                    <SelectItem value="critical" className="text-xs font-bold text-rose-600">Critical (Hold)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>Attributed Contractor / Vendor</Label>
                <Input
                  placeholder="e.g. Vendor / Trade Partner Name"
                  value={ncrAttributedTo}
                  onChange={(e) => setNcrAttributedTo(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label>Cost Impact ({getCurrencySymbol()})</Label>
                <Input
                  type="number"
                  placeholder="0"
                  value={ncrCostImpact}
                  onChange={(e) => setNcrCostImpact(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Root Cause Analysis (RCA)</Label>
              <Input
                placeholder="e.g., Component tolerance mismatch / installation deviation"
                value={ncrRca}
                onChange={(e) => setNcrRca(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label>Corrective &amp; Preventive Action (CAPA)</Label>
              <Input
                placeholder="e.g., Grouting with non-shrink epoxy mortar & re-inspection"
                value={ncrCapa}
                onChange={(e) => setNcrCapa(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setNcrModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleCreateNcr}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              Issue NCR
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Review NCR Modal ── */}
      <Dialog open={reviewNcrModalOpen} onOpenChange={setReviewNcrModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-primary" />
              Review &amp; Close NCR: {selectedNcr?.ncrNumber}
            </DialogTitle>
            <DialogDescription className="text-xs">{selectedNcr?.title}</DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label>Status</Label>
              <Select value={ncrNewStatus} onValueChange={setNcrNewStatus}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="capa_submitted" className="text-xs">CAPA Submitted</SelectItem>
                  <SelectItem value="rectified" className="text-xs">Rectified on Site</SelectItem>
                  <SelectItem value="closed" className="text-xs font-bold text-emerald-600">Closed &amp; Verified</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Updated Corrective Action (CAPA)</Label>
              <Textarea
                value={ncrReviewCapa}
                onChange={(e) => setNcrReviewCapa(e.target.value)}
                placeholder="Document verified remedial steps..."
                className="text-xs min-h-[70px]"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setReviewNcrModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleReviewNcr} className="font-bold">
              Update NCR Status
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Log Toolbox Talk Modal ── */}
      <Dialog open={tbtModalOpen} onOpenChange={setTbtModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-amber-600">
              <HardHat className="w-5 h-5" />
              Log Daily Toolbox Talk (TBT)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Quick 1-tap recording of morning safety briefing
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label>Safety Topic *</Label>
              <Select value={tbtTopic} onValueChange={setTbtTopic}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PPE & Fall Protection at Height" className="text-xs">
                    PPE &amp; Fall Protection at Height
                  </SelectItem>
                  <SelectItem value="Electrical Safety & Lockout/Tagout" className="text-xs">
                    Electrical Safety &amp; Lockout/Tagout
                  </SelectItem>
                  <SelectItem value="Housekeeping & Trip Hazards Prevention" className="text-xs">
                    Housekeeping &amp; Trip Hazards Prevention
                  </SelectItem>
                  <SelectItem value="Hot Work & Fire Extinguisher Readiness" className="text-xs">
                    Hot Work &amp; Fire Extinguisher Readiness
                  </SelectItem>
                  <SelectItem value="Chemical Handling & Ventilation" className="text-xs">
                    Chemical Handling &amp; Ventilation
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Workforce Headcount Briefed</Label>
              <Input
                type="number"
                value={tbtAttendees}
                onChange={(e) => setTbtAttendees(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label>Key Takeaways / Directives</Label>
              <Input
                placeholder="e.g. Scaffolding tagged green, double lanyards mandatory"
                value={tbtNotes}
                onChange={(e) => setTbtNotes(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setTbtModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleLogSafetyTalk}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
            >
              Save Toolbox Talk
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export default ProjectQualityTab;
