import { formatMoney, getCurrencySymbol, getTenantLocale } from "@/lib/currency";
import React, { useState, useEffect } from "react";
import {
  BrainCircuit,
  AlertTriangle,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  ShieldAlert,
  FileSpreadsheet,
  CheckCircle2,
  RefreshCw,
  ArrowRight,
  Layers,
  Building2,
  DollarSign,
  Clock,
  Send,
  HelpCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";

interface RiskData {
  riskScore: number;
  riskCategory: "low" | "moderate" | "high" | "critical";
  cpi: number;
  spi: number;
  openNcrsCount: number;
  pendingMbsCount: number;
  topRiskFactors: string[];
  recommendedMitigations: string[];
  assessedAt: string;
}

interface TakeoffItem {
  itemCode: string;
  trade: string;
  description: string;
  unit: string;
  quantity: number;
  unitRate: number;
  totalAmount: number;
}

interface TakeoffResult {
  id: number;
  title: string;
  spaceType: string;
  carpetAreaSqft: string | number;
  estimatedCost: string | number;
  ratePerSqft: number;
  items: TakeoffItem[];
  createdAt?: string;
}

export function ProjectIntelligenceTab({ projectId }: { projectId: number }) {
  const { toast } = useToast();
  const { terminology, taxConfig, domainKey } = useTenantConfig();
  const boqLabel = terminology.boqLabel || "BOQ";
  const projectLabel = terminology.projectLabel || "Project";
  const taxLabel = taxConfig.taxLabel || "Tax";
  const [riskData, setRiskData] = useState<RiskData | null>(null);
  const [takeoffs, setTakeoffs] = useState<TakeoffResult[]>([]);
  const [currentTakeoff, setCurrentTakeoff] = useState<TakeoffResult | null>(null);
  const [loadingRisk, setLoadingRisk] = useState(false);
  const [riskError, setRiskError] = useState<string | null>(null);
  const [takeoffError, setTakeoffError] = useState<string | null>(null);
  const [generatingTakeoff, setGeneratingTakeoff] = useState(false);

  // Takeoff generator form
  const [takeoffForm, setTakeoffForm] = useState({
    title: `${projectLabel} ${boqLabel} Estimate`,
    spaceType: domainKey === "software_it" ? "enterprise_software_delivery" : domainKey === "infrastructure" ? "highway_epc_package" : "commercial_office",
    carpetAreaSqft: domainKey === "software_it" ? "6" : "5000",
    promptText:
      `Describe key scope, materials, deliverables, or specifications for automated ${boqLabel} generation...`,
  });

  const fetchRisk = async () => {
    try {
      setLoadingRisk(true);
      setRiskError(null);
      const res = await fetch(`/api/enterprise/projects/${projectId}/risk-analysis`, { credentials: "include" });
      const json = await parseJsonResponseSafely(res);
      if (json?.success) setRiskData(json.data);
    } catch (err: any) {
      setRiskError(formatFriendlyErrorMessage(err, "Unable to run live risk audit right now."));
    } finally {
      setLoadingRisk(false);
    }
  };

  const fetchTakeoffs = async () => {
    try {
      setTakeoffError(null);
      const res = await fetch(`/api/enterprise/projects/${projectId}/takeoffs`, { credentials: "include" });
      const json = await parseJsonResponseSafely(res);
      if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
        setTakeoffs(json.data);
        setCurrentTakeoff(json.data[0]);
      } else {
        setTakeoffs([]);
        setCurrentTakeoff(null);
      }
    } catch (err: any) {
      setTakeoffError(formatFriendlyErrorMessage(err, "Unable to load smart BOQ takeoffs right now."));
    }
  };

  useEffect(() => {
    fetchRisk();
    fetchTakeoffs();
  }, [projectId]);

  const handleGenerateTakeoff = async () => {
    if (!takeoffForm.title || !takeoffForm.carpetAreaSqft) {
      toast({ title: "Validation Error", description: "Title and carpet area in sqft are required.", variant: "destructive" });
      return;
    }

    try {
      setGeneratingTakeoff(true);
      const res = await fetch("/api/enterprise/boq-takeoff/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          ...takeoffForm,
        }),
      });

      const json = await parseJsonResponseSafely(res);
      if (json?.success) {
        toast({ title: "Takeoff Generated", description: `Turnkey estimate computed: ${formatMoney(json.data.totalEstimatedCost)}` });
        setCurrentTakeoff(json.data);
        fetchTakeoffs();
      }
    } catch (err: any) {
      toast({
        title: "Couldn't generate takeoff",
        description: formatFriendlyErrorMessage(err, "Please verify your takeoff details and try again."),
        variant: "destructive",
      });
    } finally {
      setGeneratingTakeoff(false);
    }
  };

  const formatCurrency = (amt: number | string) => formatMoney(amt);

  return (
    <div className="space-y-6">
      {/* ─── Top Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-xl border shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              AI Project Intelligence & Predictive Analytics
            </h2>
            <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 gap-1">
              <Sparkles className="w-3 h-3 text-purple-600" /> GenAI Takeoff & Risk Engine
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated multi-factor risk scoring, critical delay forecast, and natural language BOQ cost estimation.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchRisk}
          disabled={loadingRisk}
          className="text-xs gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingRisk ? "animate-spin" : ""}`} />
          Refresh Live Audit
        </Button>
      </div>

      {/* ─── Main Content Tabs ─────────────────────────────────────────────────── */}
      <Tabs defaultValue="risk" className="space-y-4">
        <TabsList>
          <TabsTrigger value="risk" className="text-xs gap-1.5">
            <BrainCircuit className="w-3.5 h-3.5" /> Predictive Risk & Health Audit
          </TabsTrigger>
          <TabsTrigger value="takeoff" className="text-xs gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> Smart BOQ Takeoff Studio
          </TabsTrigger>
        </TabsList>

        {(riskError || takeoffError) && (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-destructive">
              <span>{riskError || takeoffError}</span>
              <Button size="sm" variant="outline" onClick={() => { fetchRisk(); fetchTakeoffs(); }}>
                Retry
              </Button>
            </CardContent>
          </Card>
        )}

        {/* ─── TAB 1: Predictive Risk & Health Audit ───────────────────────────── */}
        <TabsContent value="risk" className="space-y-4">
          {riskData ? (
            <div className="space-y-4">
              {/* Composite Health Overview Banner */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Risk Score Card */}
                <Card
                  className={`border ${
                    riskData.riskScore >= 75
                      ? "bg-red-50/70 border-red-300"
                      : riskData.riskScore >= 50
                      ? "bg-amber-50/70 border-amber-300"
                      : "bg-emerald-50/70 border-emerald-300"
                  }`}
                >
                  <CardContent className="p-4 flex flex-col justify-between h-full">
                    <div className="flex justify-between items-start">
                      <span className="text-xs font-bold text-slate-600 uppercase">Composite Risk Score</span>
                      <Badge
                        className={`text-[10px] ${
                          riskData.riskScore >= 75
                            ? "bg-red-600 text-white"
                            : riskData.riskScore >= 50
                            ? "bg-amber-600 text-white"
                            : "bg-emerald-600 text-white"
                        }`}
                      >
                        {riskData.riskCategory.toUpperCase()} RISK
                      </Badge>
                    </div>

                    <div className="my-2">
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-black text-slate-900">{riskData.riskScore}</span>
                        <span className="text-sm font-semibold text-slate-500">/ 100</span>
                      </div>
                      <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden mt-1.5">
                        <div
                          className={`h-full ${
                            riskData.riskScore >= 75
                              ? "bg-red-600"
                              : riskData.riskScore >= 50
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                          }`}
                          style={{ width: `${riskData.riskScore}%` }}
                        />
                      </div>
                    </div>

                    <span className="text-[10px] text-slate-500">
                      Evaluated: {new Date(riskData.assessedAt).toLocaleDateString(getTenantLocale())}
                    </span>
                  </CardContent>
                </Card>

                {/* Efficiency KPI Cards */}
                <Card>
                  <CardContent className="p-4 flex flex-col justify-between h-full">
                    <span className="text-xs font-bold text-slate-500 uppercase">Performance Indices</span>
                    <div className="grid grid-cols-2 gap-2 my-2">
                      <div className="bg-slate-50 p-2 rounded border">
                        <span className="text-[10px] text-slate-500 block">Cost (CPI)</span>
                        <span className="text-lg font-bold text-emerald-700">{riskData.cpi}</span>
                      </div>
                      <div className="bg-slate-50 p-2 rounded border">
                        <span className="text-[10px] text-slate-500 block">Schedule (SPI)</span>
                        <span className="text-lg font-bold text-amber-600">{riskData.spi}</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      {Number(riskData.cpi) >= 1 ? "Cost under budget" : Number(riskData.cpi) > 0 ? "Cost variance alert" : "Cost baseline active"};{" "}
                      {Number(riskData.spi) >= 0.95 ? "schedule on track" : Number(riskData.spi) > 0 ? "schedule lag detected" : "schedule baseline active"}
                    </span>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4 flex flex-col justify-between h-full">
                    <span className="text-xs font-bold text-slate-500 uppercase">Open Quality NCRs</span>
                    <div className="my-2 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-red-600">{riskData.openNcrsCount}</span>
                      <span className="text-xs text-slate-600">Pending Rectification</span>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      Hold-point stage gates locked until closed
                    </span>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4 flex flex-col justify-between h-full">
                    <span className="text-xs font-bold text-slate-500 uppercase">Uncertified MBs</span>
                    <div className="my-2 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-amber-600">{riskData.pendingMbsCount}</span>
                      <span className="text-xs text-slate-600">Awaiting Joint Verification</span>
                    </div>
                    <span className="text-[10px] text-slate-500">Subcontractor billing release blocked</span>
                  </CardContent>
                </Card>
              </div>

              {/* Identified Risk Factors & Mitigation Roadmap */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Risk Factors */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      Top Identified Risk Factors
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Automated telemetry from DPRs, quality checklists, and procurement status.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="space-y-2.5">
                      {riskData.topRiskFactors.map((factor, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2.5 p-2.5 rounded-lg bg-amber-50/50 border border-amber-200/70 text-xs text-slate-800"
                        >
                          <span className="w-5 h-5 rounded-full bg-amber-200 text-amber-900 font-bold flex items-center justify-center shrink-0 text-[10px]">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed">{factor}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                {/* Mitigations */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Prioritized Mitigation Roadmap
                    </CardTitle>
                    <CardDescription className="text-xs text-slate-500">
                      Actionable interventions recommended to protect schedule and commercial margins.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-2">
                    <div className="space-y-2.5">
                      {riskData.recommendedMitigations.map((mitigation, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2.5 p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-200/70 text-xs text-slate-800"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{mitigation}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : (
            <Card>
              <CardContent className="p-8 text-center text-slate-500 text-xs">
                Loading live risk assessment...
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ─── TAB 2: Smart BOQ Takeoff Studio ─────────────────────────────────── */}
        <TabsContent value="takeoff" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Input Form */}
            <Card className="lg:col-span-1">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-600" />
                  Takeoff Generator
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Input room dimensions and finish specifications to automatically generate itemized BOQ lines.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <Label className="text-xs">Takeoff Title</Label>
                  <Input
                    value={takeoffForm.title}
                    onChange={(e) => setTakeoffForm({ ...takeoffForm, title: e.target.value })}
                    className="h-8 text-xs mt-1"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs">Package / Scope Type</Label>
                    <Select
                      value={takeoffForm.spaceType}
                      onValueChange={(v) => setTakeoffForm({ ...takeoffForm, spaceType: v })}
                    >
                      <SelectTrigger className="h-8 text-xs mt-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="commercial_office">Commercial / Office</SelectItem>
                        <SelectItem value="retail_showroom">Retail / Flagship</SelectItem>
                        <SelectItem value="hospitality">Hospitality / Institutional</SelectItem>
                        <SelectItem value="healthcare_clinic">Healthcare / Lab</SelectItem>
                        <SelectItem value="architectural_commission">Architecture Studio</SelectItem>
                        <SelectItem value="highway_epc_package">Infrastructure Package</SelectItem>
                        <SelectItem value="enterprise_software_delivery">Software / IT Delivery</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-xs">
                      {domainKey === "software_it" ? "Effort / Sprints Scale" : domainKey === "infrastructure" ? "Length / Area Scale" : "Area / Scale Units"}
                    </Label>
                    <Input
                      type="number"
                      value={takeoffForm.carpetAreaSqft}
                      onChange={(e) => setTakeoffForm({ ...takeoffForm, carpetAreaSqft: e.target.value })}
                      className="h-8 text-xs mt-1 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs">Technical &amp; Scope Specifications</Label>
                  <Textarea
                    rows={4}
                    value={takeoffForm.promptText}
                    onChange={(e) => setTakeoffForm({ ...takeoffForm, promptText: e.target.value })}
                    className="text-xs mt-1 leading-relaxed"
                    placeholder={`Describe specifications, materials, or deliverables for ${boqLabel} estimation...`}
                  />
                </div>

                <Button
                  onClick={handleGenerateTakeoff}
                  disabled={generatingTakeoff}
                  className="w-full bg-purple-600 hover:bg-purple-700 text-white text-xs gap-1.5 mt-2"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${generatingTakeoff ? "animate-spin" : ""}`} />
                  {generatingTakeoff ? "Computing Norms & Quantities…" : "Generate Itemized BOQ Takeoff"}
                </Button>
              </CardContent>
            </Card>

            {/* Results Display */}
            <div className="lg:col-span-2 space-y-4">
              {currentTakeoff ? (
                <Card>
                  <CardHeader className="pb-3 border-b">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                      <div>
                        <CardTitle className="text-base font-bold text-slate-900">
                          {currentTakeoff.title}
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                          Carpet Area: <strong>{currentTakeoff.carpetAreaSqft} sqft</strong> | Space:{" "}
                          <strong>{currentTakeoff.spaceType}</strong>
                        </CardDescription>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 uppercase font-bold block">
                          Total Turnkey Estimate
                        </span>
                        <span className="text-lg font-black text-purple-700">
                          {formatCurrency(currentTakeoff.estimatedCost)}
                        </span>
                        <span className="text-[11px] text-slate-600 block">
                          {formatMoney(currentTakeoff.ratePerSqft || Math.round(Number(currentTakeoff.estimatedCost) / Number(currentTakeoff.carpetAreaSqft)))} / sqft
                        </span>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700 font-semibold border-b">
                            <th className="py-2 px-3 w-16">Code</th>
                            <th className="py-2 px-3 w-28">Trade</th>
                            <th className="py-2 px-3 min-w-[200px]">Specification</th>
                            <th className="py-2 px-3 text-right w-16">Unit</th>
                            <th className="py-2 px-3 text-right w-20">Qty</th>
                            <th className="py-2 px-3 text-right w-24">Rate ({getCurrencySymbol()})</th>
                            <th className="py-2 px-3 text-right w-28">Total ({getCurrencySymbol()})</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {currentTakeoff.items?.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-bold text-slate-700">
                                {item.itemCode}
                              </td>
                              <td className="py-2 px-3">
                                <Badge variant="outline" className="text-[9px]">
                                  {item.trade}
                                </Badge>
                              </td>
                              <td className="py-2 px-3 text-slate-900 font-medium">
                                {item.description}
                              </td>
                              <td className="py-2 px-3 text-right text-slate-600">{item.unit}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-slate-800">
                                {item.quantity}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-slate-600">
                                {formatMoney(item.unitRate)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-purple-900">
                                {formatMoney(item.totalAmount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="bg-purple-50/70 border-t border-purple-200 font-bold">
                            <td colSpan={6} className="py-2.5 px-3 text-right text-purple-900">
                              Estimated {projectLabel} Total (Excl. {taxLabel}):
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-sm text-purple-900">
                              {formatCurrency(currentTakeoff.estimatedCost)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent className="p-12 text-center text-slate-500 text-xs">
                    <Sparkles className="w-8 h-8 text-purple-400 mx-auto mb-2 opacity-50" />
                    Enter your space parameters on the left and click "Generate Itemized BOQ Takeoff".
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
