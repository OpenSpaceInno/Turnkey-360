import { formatMoney } from "@/lib/currency";
import React, { useState, useEffect } from "react";
import {
  Building2,
  TrendingUp,
  MapPin,
  Plus,
  ArrowUpRight,
  ShieldCheck,
  DollarSign,
  Briefcase,
  Users,
  CheckCircle2,
  Globe,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";

interface Branch {
  id: number;
  code: string;
  name: string;
  city: string;
  state: string;
  gstin: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  isHeadquarters: boolean;
  status: string;
  projectCount?: number;
  activeSitesCount?: number;
  totalContractValue?: number;
}

interface FinancialBreakdown {
  branchId: number;
  branchCode: string;
  branchName: string;
  city: string;
  state: string;
  projectCount: number;
  turnover: number;
  billed: number;
  collected: number;
  outstandingReceivables: number;
  operatingMarginPercent: number;
}

interface ConsolidatedData {
  consolidatedMetrics: {
    totalTurnover: number;
    totalBilled: number;
    totalCollected: number;
    totalOutstanding: number;
    collectionEfficiencyPercent: number;
    activeBranchesCount: number;
    totalProjectsAcrossBranches: number;
  };
  branchBreakdown: FinancialBreakdown[];
}

export function MultiBranchHub() {
  const { toast } = useToast();
  const { taxConfig, terminology } = useTenantConfig();
  const taxIdLabel = taxConfig.taxIdLabel || "Tax ID";
  const projectLabel = terminology.projectLabel || "Project";
  const [branches, setBranches] = useState<Branch[]>([]);
  const [financials, setFinancials] = useState<ConsolidatedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    code: "",
    name: "",
    city: "",
    state: "",
    gstin: "",
    address: "",
    phone: "",
    email: "",
    isHeadquarters: false,
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const [bRes, fRes] = await Promise.all([
        fetch("/api/enterprise/branches", { credentials: "include" }),
        fetch("/api/enterprise/branches/consolidated-financials", { credentials: "include" }),
      ]);

      if (!bRes.ok) {
        const err = await bRes.json().catch(() => ({}));
        throw new Error(err.error || `Failed to load branches (${bRes.status})`);
      }

      const bJson = await bRes.json();
      if (bJson.success) setBranches(Array.isArray(bJson.data) ? bJson.data : []);

      if (fRes.ok) {
        const fJson = await fRes.json();
        if (fJson.success) setFinancials(fJson.data);
      }
    } catch (err: any) {
      setLoadError(err?.message || "Unable to load multi-branch consolidated data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateBranch = async () => {
    if (!form.code || !form.name || !form.city || !form.state) {
      toast({ title: "Validation Error", description: "Code, Name, City, and State are required.", variant: "destructive" });
      return;
    }

    try {
      const res = await fetch("/api/enterprise/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(form),
      });

      if (res.ok) {
        toast({ title: "Branch Created", description: `Branch ${form.name} (${form.code}) registered successfully.` });
        setCreateOpen(false);
        setForm({
          code: "",
          name: "",
          city: "",
          state: "",
          gstin: "",
          address: "",
          phone: "",
          email: "",
          isHeadquarters: false,
        });
        fetchData();
      } else {
        const data = await res.json();
        toast({ title: "Error", description: data.error || "Failed to create branch", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Network Error", description: err.message, variant: "destructive" });
    }
  };

  const formatLakhs = (amt: number) => formatMoney(amt, undefined, { compact: true });

  return (
    <div className="space-y-6">
      {/* ─── Top Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-xl border shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Multi-Branch Regional Enterprise Hub
            </h2>
            <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200 gap-1">
              <Globe className="w-3 h-3 text-sky-600" /> Multi-Region Operations
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Consolidated multi-regional accounting, branch-level {projectLabel.toLowerCase()} portfolios, and {taxIdLabel} compliance.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setCreateOpen(true)}
          className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> Add Regional Branch
        </Button>
      </div>

      {loadError && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{loadError}</span>
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void fetchData()}>
            Retry
          </Button>
        </div>
      )}

      {loading && branches.length === 0 && !loadError && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-36 rounded-xl bg-muted/60 animate-pulse" />
          ))}
        </div>
      )}

      {/* ─── Consolidated Financial Metrics ───────────────────────────────────── */}
      {financials && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
          <Card className="bg-slate-50 border-slate-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-slate-500">Total Turnover</span>
              <p className="text-base font-bold text-slate-900 mt-0.5">
                {formatLakhs(financials.consolidatedMetrics.totalTurnover)}
              </p>
              <span className="text-[10px] text-slate-400">
                Across {financials.consolidatedMetrics.activeBranchesCount} regional hubs
              </span>
            </CardContent>
          </Card>

          <Card className="bg-blue-50/50 border-blue-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-blue-600">Total Billed</span>
              <p className="text-base font-bold text-blue-900 mt-0.5">
                {formatLakhs(financials.consolidatedMetrics.totalBilled)}
              </p>
              <span className="text-[10px] text-blue-500">Gross progressive bills</span>
            </CardContent>
          </Card>

          <Card className="bg-emerald-50/50 border-emerald-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-emerald-600">Total Collected</span>
              <p className="text-base font-bold text-emerald-900 mt-0.5">
                {formatLakhs(financials.consolidatedMetrics.totalCollected)}
              </p>
              <span className="text-[10px] text-emerald-600 font-semibold">
                {financials.consolidatedMetrics.collectionEfficiencyPercent}% Efficiency
              </span>
            </CardContent>
          </Card>

          <Card className="bg-amber-50/50 border-amber-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-amber-600">Receivables</span>
              <p className="text-base font-bold text-amber-900 mt-0.5">
                {formatLakhs(financials.consolidatedMetrics.totalOutstanding)}
              </p>
              <span className="text-[10px] text-amber-600">Pending client remittances</span>
            </CardContent>
          </Card>

          <Card className="bg-purple-50/50 border-purple-200">
            <CardContent className="p-3">
              <span className="text-[10px] uppercase font-bold text-purple-600">Total Projects</span>
              <p className="text-base font-bold text-purple-900 mt-0.5">
                {financials.consolidatedMetrics.totalProjectsAcrossBranches} Sites
              </p>
              <span className="text-[10px] text-purple-600">Active commercial fits</span>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ─── Regional Branch Directory Cards ─────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {branches.map((b) => (
          <Card
            key={b.id}
            className={`transition-all hover:shadow-md border ${
              b.isHeadquarters ? "border-indigo-300 bg-indigo-50/20" : ""
            }`}
          >
            <CardHeader className="p-3.5 pb-2">
              <div className="flex justify-between items-start">
                <span className="font-mono font-bold text-xs bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border">
                  {b.code}
                </span>
                {b.isHeadquarters && (
                  <Badge className="bg-indigo-600 text-white text-[9px] h-4 px-1">HEADQUARTERS</Badge>
                )}
              </div>
              <CardTitle className="text-sm font-bold text-slate-900 mt-2 leading-tight">
                {b.name}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3 shrink-0" />
                {b.city}, {b.state}
              </CardDescription>
            </CardHeader>

            <CardContent className="p-3.5 pt-0 space-y-2 text-xs">
              <div className="bg-white p-2 rounded border text-[11px] space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>{taxIdLabel}:</span>
                  <span className="font-mono font-bold text-slate-900">{b.gstin}</span>
                </div>
                {b.phone && (
                  <div className="flex justify-between text-slate-600">
                    <span>Phone:</span>
                    <span className="text-slate-800">{b.phone}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t text-center">
                <div className="bg-slate-50 p-1.5 rounded">
                  <span className="text-[10px] text-slate-500 block">{projectLabel}s</span>
                  <span className="text-xs font-bold text-slate-800">{b.projectCount ?? 0}</span>
                </div>
                <div className="bg-slate-50 p-1.5 rounded">
                  <span className="text-[10px] text-slate-500 block">Contract Val</span>
                  <span className="text-xs font-bold text-indigo-700">
                    {formatLakhs(b.totalContractValue ?? 0)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* ─── Consolidated Regional Performance Breakdown Table ───────────────── */}
      <Card>
        <CardHeader className="pb-3 border-b">
          <CardTitle className="text-sm font-bold text-slate-900">
            Regional Branch Performance & Financial Ledger
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Branch-level revenue, progressive billing, collections, and operating margin analysis.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-semibold border-b">
                  <th className="py-2.5 px-3 w-20">Code</th>
                  <th className="py-2.5 px-3 min-w-[200px]">Branch / Regional Entity</th>
                  <th className="py-2.5 px-3 w-24">Location</th>
                  <th className="py-2.5 px-3 text-center w-16">Projects</th>
                  <th className="py-2.5 px-3 text-right w-24">Turnover</th>
                  <th className="py-2.5 px-3 text-right w-24">Billed</th>
                  <th className="py-2.5 px-3 text-right w-24">Collected</th>
                  <th className="py-2.5 px-3 text-right w-24">Receivables</th>
                  <th className="py-2.5 px-3 text-center w-20">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {financials?.branchBreakdown.map((row) => (
                  <tr key={row.branchId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                      {row.branchCode}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {row.branchName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {row.city}, {row.state}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-800">
                      {row.projectCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-800">
                      {formatLakhs(row.turnover)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-blue-700 font-semibold">
                      {formatLakhs(row.billed)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                      {formatLakhs(row.collected)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-amber-700">
                      {formatLakhs(row.outstandingReceivables)}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-purple-700">
                      {row.operatingMarginPercent}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ─── Modal: Add Regional Branch ──────────────────────────────────────── */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Register New Regional Branch</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Provision a new regional hub with {taxIdLabel} and corporate attribution.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Branch Code *</Label>
                <Input
                  placeholder="e.g. PNQ-01"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div>
                <Label className="text-xs">Tax Registration ID</Label>
                <Input
                  placeholder="Optional VAT / GSTIN / EIN"
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Branch / Office Name *</Label>
              <Input
                placeholder="e.g. Pune Regional Fitout Hub"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">City *</Label>
                <Input
                  placeholder="e.g. Pune"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">State *</Label>
                <Input
                  placeholder="e.g. Maharashtra"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs">Office Address</Label>
              <Input
                placeholder="e.g. Level 3, Hinjewadi Phase 1, Pune"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Phone</Label>
                <Input
                  placeholder="+91 20 1234 5678"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
              <div>
                <Label className="text-xs">Email</Label>
                <Input
                  placeholder="pune@turnkey360.in"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateBranch} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              Save Regional Branch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
