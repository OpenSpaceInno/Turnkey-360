import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Wrench,
  Fuel,
  Clock,
  AlertTriangle,
  PlusCircle,
  Truck,
  CheckCircle2,
  DollarSign,
  Activity,
  Layers,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface ProjectEquipmentTabProps {
  projectId: number;
}

const CATEGORIES = [
  "all",
  "machinery",
  "power",
  "tools",
  "lifting",
  "scaffolding",
  "concrete",
  "compute_assets",
];

export const ProjectEquipmentTab: React.FC<ProjectEquipmentTabProps> = ({ projectId }) => {
  const queryClient = useQueryClient();
  const { domainKey } = useTenantConfig();
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [activeEquipmentForLog, setActiveEquipmentForLog] = useState<any | null>(null);

  // New Equipment Form State
  const [newEquipment, setNewEquipment] = useState({
    name: "",
    category: domainKey === "software_it" ? "compute_assets" : domainKey === "construction" || domainKey === "infrastructure" ? "concrete" : "tools",
    ownershipType: "hired",
    rateType: "daily",
    rate: 1800,
    operatorName: "",
    status: "operational",
  });

  // Daily Usage & Fuel Log Form State
  const [usageLog, setUsageLog] = useState({
    logDate: new Date().toISOString().slice(0, 10),
    hoursOperated: 8,
    fuelConsumedLiters: 15,
    fuelCost: 1380, // 15L * 92
    breakdownHours: 0,
    operatorName: "",
    remarks: "",
  });

  // Query project equipment
  const { data: equipmentList = [], isLoading: isEquipmentLoading, isError: isEquipmentError, error: equipmentError, refetch: refetchEquipment } = useQuery({
    queryKey: ["project-equipment", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/equipment?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Query equipment cost summary
  const { data: costSummary } = useQuery({
    queryKey: ["equipment-cost-summary", projectId],
    queryFn: async () => {
      const res = await fetch(`/api/equipment/cost-summary?projectId=${projectId}`, { credentials: "include" });
      return parseJsonResponseSafely(res);
    },
  });

  // Register equipment mutation
  const registerEquipmentMutation = useMutation({
    mutationFn: async (payload: typeof newEquipment) => {
      const res = await fetch("/api/equipment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...payload, projectId }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-equipment", projectId] });
      queryClient.invalidateQueries({ queryKey: ["equipment-cost-summary", projectId] });
      setIsRegisterOpen(false);
      setNewEquipment({
        name: "",
        category: "concrete",
        ownershipType: "hired",
        rateType: "daily",
        rate: 1800,
        operatorName: "",
        status: "operational",
      });
    },
  });

  // Log usage mutation
  const logUsageMutation = useMutation({
    mutationFn: async (payload: typeof usageLog) => {
      if (!activeEquipmentForLog) return;
      const res = await fetch(`/api/equipment/${activeEquipmentForLog.id}/logs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...payload, projectId }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-equipment", projectId] });
      queryClient.invalidateQueries({ queryKey: ["equipment-cost-summary", projectId] });
      setIsLogOpen(false);
      setActiveEquipmentForLog(null);
    },
  });

  // Update status mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await fetch(`/api/equipment/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project-equipment", projectId] });
      queryClient.invalidateQueries({ queryKey: ["equipment-cost-summary", projectId] });
    },
  });

  const filteredEquipment = equipmentList.filter((eq: any) => {
    return selectedCategory === "all" || eq.category === selectedCategory;
  });

  return (
    <div className="space-y-6">
      {isEquipmentError && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>{formatFriendlyErrorMessage(equipmentError, "Unable to load project equipment right now.")}</span>
          <Button size="sm" variant="outline" onClick={() => refetchEquipment()}>Retry</Button>
        </div>
      )}
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-4">
        <div>
          <h3 className="font-bold text-base text-foreground flex items-center gap-2">
            <Truck className="w-5 h-5 text-primary" /> Plant, Machinery & Equipment Control
          </h3>
          <p className="text-xs text-muted-foreground">
            Daily machine hour tracking, diesel fuel consumption logging, and plant hire cost accounting
          </p>
        </div>

        <Button size="sm" onClick={() => setIsRegisterOpen(true)} className="gap-2 bg-primary text-primary-foreground">
          <PlusCircle className="w-4 h-4" /> Add Equipment Asset
        </Button>
      </div>

      {/* KPI Cost & Operational Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 bg-card border rounded-lg">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
            <span>Active Machines</span>
            <Activity className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl font-bold text-foreground">
            {costSummary?.operationalCount || 0} / {costSummary?.assignedCount || 0}
          </p>
          <span className="text-[10px] text-emerald-600 font-medium">Operational on Site</span>
        </div>

        <div className="p-3 bg-card border rounded-lg">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
            <span>Machine Hours Logged</span>
            <Clock className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-bold font-mono text-foreground">
            {costSummary?.totalHoursOperated || 0} Hrs
          </p>
          <span className="text-[10px] text-muted-foreground">Across all trades</span>
        </div>

        <div className="p-3 bg-card border rounded-lg">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
            <span>Diesel Fuel Consumed</span>
            <Fuel className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-bold font-mono text-foreground">
            {costSummary?.totalDieselLiters || 0} L
          </p>
          <span className="text-[10px] text-amber-600 font-medium font-mono">
            {formatMoney(costSummary?.totalDieselCost || 0)} fuel cost
          </span>
        </div>

        <div className="p-3 bg-card border rounded-lg">
          <div className="flex items-center justify-between text-muted-foreground text-xs mb-1">
            <span>Total Plant & Hire Cost</span>
            <DollarSign className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-xl font-bold font-mono text-foreground">
            {formatMoney(costSummary?.totalPlantCost || 0)}
          </p>
          <span className="text-[10px] text-muted-foreground">Hire charges + fuel</span>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-3 py-1 text-xs rounded-full whitespace-nowrap font-medium capitalize transition-colors ${
              selectedCategory === cat
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Equipment List Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {isEquipmentLoading ? (
          <div className="col-span-3 py-12 text-center text-muted-foreground text-xs">
            Loading project plant & equipment...
          </div>
        ) : filteredEquipment.length === 0 ? (
          <div className="col-span-3 py-12 text-center text-muted-foreground text-xs border border-dashed rounded-lg">
            No machinery registered for this category. Click &quot;Add Equipment Asset&quot; to register plant machinery.
          </div>
        ) : (
          filteredEquipment.map((eq: any) => (
            <div key={eq.id} className="p-4 bg-card border rounded-lg space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div>
                    <h4 className="font-bold text-sm text-foreground line-clamp-1">{eq.name}</h4>
                    <span className="text-[10px] text-muted-foreground font-mono">{eq.assetCode}</span>
                  </div>
                  <Badge
                    variant={eq.status === "operational" ? "default" : eq.status === "breakdown" ? "destructive" : "secondary"}
                    className="text-[10px] uppercase font-bold shrink-0"
                  >
                    {eq.status}
                  </Badge>
                </div>

                <div className="text-xs space-y-1.5 text-muted-foreground pt-1 border-t">
                  <div className="flex items-center justify-between">
                    <span>Category:</span>
                    <span className="font-medium text-foreground capitalize">{eq.category}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Ownership / Source:</span>
                    <span className="font-medium text-foreground capitalize">{eq.ownershipType}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Hire Rate:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatMoney(Number(eq.rate))} / {eq.rateType}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Operator in Charge:</span>
                    <span className="font-medium text-foreground">{eq.operatorName || "Field Crew"}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full text-xs h-7 gap-1"
                  onClick={() => {
                    setActiveEquipmentForLog(eq);
                    setUsageLog({
                      logDate: new Date().toISOString().slice(0, 10),
                      hoursOperated: 8,
                      fuelConsumedLiters: eq.category === "power" ? 35 : 12,
                      fuelCost: (eq.category === "power" ? 35 : 12) * 92,
                      breakdownHours: 0,
                      operatorName: eq.operatorName || "",
                      remarks: "",
                    });
                    setIsLogOpen(true);
                  }}
                >
                  <Fuel className="w-3.5 h-3.5 text-amber-600" /> Log Hours & Fuel
                </Button>

                {eq.status === "breakdown" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 text-emerald-600 border-emerald-600/30 hover:bg-emerald-50 shrink-0"
                    onClick={() => updateStatusMutation.mutate({ id: eq.id, status: "operational" })}
                  >
                    Set Ready
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-7 text-red-600 border-red-600/30 hover:bg-red-50 shrink-0"
                    onClick={() => updateStatusMutation.mutate({ id: eq.id, status: "breakdown" })}
                  >
                    Report Issue
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* ─────────────────────────────────────────────────────────────────────────────
          REGISTER EQUIPMENT MODAL
         ───────────────────────────────────────────────────────────────────────────── */}
      <Dialog open={isRegisterOpen} onOpenChange={setIsRegisterOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Wrench className="w-5 h-5 text-primary" /> Register Plant & Machinery
            </DialogTitle>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              registerEquipmentMutation.mutate(newEquipment);
            }}
            className="space-y-3 pt-2 text-xs"
          >
            <div>
              <label className="font-semibold block mb-1">Equipment / Machinery Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Tower Builder Hoist 1-Ton Capacity"
                value={newEquipment.name}
                onChange={(e) => setNewEquipment({ ...newEquipment, name: e.target.value })}
                className="w-full border rounded p-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Category *</label>
                <select
                  value={newEquipment.category}
                  onChange={(e) => setNewEquipment({ ...newEquipment, category: e.target.value })}
                  className="w-full border rounded p-2 text-xs capitalize"
                >
                  {CATEGORIES.filter((c) => c !== "all").map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">Ownership *</label>
                <select
                  value={newEquipment.ownershipType}
                  onChange={(e) => setNewEquipment({ ...newEquipment, ownershipType: e.target.value })}
                  className="w-full border rounded p-2 text-xs capitalize"
                >
                  <option value="hired">Hired (Plant Vendor)</option>
                  <option value="owned">Company Owned</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Hire Rate ({getCurrencySymbol()}) *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={newEquipment.rate}
                  onChange={(e) => setNewEquipment({ ...newEquipment, rate: parseFloat(e.target.value) || 0 })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Billing Frequency</label>
                <select
                  value={newEquipment.rateType}
                  onChange={(e) => setNewEquipment({ ...newEquipment, rateType: e.target.value })}
                  className="w-full border rounded p-2 text-xs capitalize"
                >
                  <option value="daily">Per Day</option>
                  <option value="hourly">Per Hour</option>
                  <option value="monthly">Per Month</option>
                </select>
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">Operator In Charge</label>
              <input
                type="text"
                placeholder="e.g. Sunil Shinde / Dedicated Operator"
                value={newEquipment.operatorName}
                onChange={(e) => setNewEquipment({ ...newEquipment, operatorName: e.target.value })}
                className="w-full border rounded p-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsRegisterOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={registerEquipmentMutation.isPending} className="bg-primary text-primary-foreground">
                {registerEquipmentMutation.isPending ? "Saving..." : "Save Equipment"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ─────────────────────────────────────────────────────────────────────────────
          DAILY USAGE & DIESEL LOG MODAL
         ───────────────────────────────────────────────────────────────────────────── */}
      <Dialog open={isLogOpen} onOpenChange={setIsLogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Fuel className="w-5 h-5 text-amber-600" /> Log Hours & Fuel: {activeEquipmentForLog?.name}
            </DialogTitle>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              logUsageMutation.mutate(usageLog);
            }}
            className="space-y-3 pt-2 text-xs"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Log Date *</label>
                <input
                  type="date"
                  required
                  value={usageLog.logDate}
                  onChange={(e) => setUsageLog({ ...usageLog, logDate: e.target.value })}
                  className="w-full border rounded p-2 text-xs"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Hours Operated (Hrs) *</label>
                <input
                  type="number"
                  min="0"
                  max="24"
                  step="0.5"
                  required
                  value={usageLog.hoursOperated}
                  onChange={(e) => setUsageLog({ ...usageLog, hoursOperated: parseFloat(e.target.value) || 0 })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold block mb-1">Diesel Consumed (Liters)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={usageLog.fuelConsumedLiters}
                  onChange={(e) => {
                    const liters = parseFloat(e.target.value) || 0;
                    setUsageLog({
                      ...usageLog,
                      fuelConsumedLiters: liters,
                      fuelCost: liters * 92,
                    });
                  }}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Fuel Cost ({getCurrencySymbol()} @ 92/L)</label>
                <input
                  type="number"
                  min="0"
                  value={usageLog.fuelCost}
                  onChange={(e) => setUsageLog({ ...usageLog, fuelCost: parseFloat(e.target.value) || 0 })}
                  className="w-full border rounded p-2 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label className="font-semibold block mb-1">Breakdown / Idle Hours (if any)</label>
              <input
                type="number"
                min="0"
                max="24"
                step="0.5"
                value={usageLog.breakdownHours}
                onChange={(e) => setUsageLog({ ...usageLog, breakdownHours: parseFloat(e.target.value) || 0 })}
                className="w-full border rounded p-2 text-xs font-mono"
              />
            </div>

            <div>
              <label className="font-semibold block mb-1">Site Activity Remarks</label>
              <textarea
                rows={2}
                placeholder="e.g. Active shift operation / zone deployment notes"
                value={usageLog.remarks}
                onChange={(e) => setUsageLog({ ...usageLog, remarks: e.target.value })}
                className="w-full border rounded p-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsLogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={logUsageMutation.isPending} className="bg-amber-600 hover:bg-amber-700 text-white">
                {logUsageMutation.isPending ? "Logging..." : "Record Usage Entry"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
