import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseJsonResponseSafely } from "@/lib/authFetch";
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
import {
  useListProjects,
} from "@workspace/api-client-react";
import { offlineFetch } from "@/lib/offlineQueue";
import { ShoppingCart, Flame, Package } from "lucide-react";

interface QuickMaterialRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: number;
}

export function QuickMaterialRequestDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: QuickMaterialRequestDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { terminology, fieldOps } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const materialLabel = terminology.materialLabel || "Materials";
  const consumables = fieldOps.quickMaterials;
  const { data: projects } = useListProjects();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [projectId, setProjectId] = useState<number>(defaultProjectId || 0);
  const [budgetItemId, setBudgetItemId] = useState<string>("");
  const [materialName, setMaterialName] = useState(() => consumables[0]?.name || "");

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
  const [quantity, setQuantity] = useState(() => String(consumables[0]?.defaultQty || 1));
  const [unit, setUnit] = useState(() => consumables[0]?.unit || "Units");
  const [selectedPreset, setSelectedPreset] = useState<string>(() => consumables[0]?.name || "");
  const [requiredDate, setRequiredDate] = useState(
    new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10)
  );
  const [isUrgent, setIsUrgent] = useState(false);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (consumables.length > 0 && !consumables.some((c) => c.name === selectedPreset)) {
      setSelectedPreset(consumables[0]!.name);
      setMaterialName(consumables[0]!.name);
      setQuantity(String(consumables[0]!.defaultQty));
      setUnit(consumables[0]!.unit);
    }
  }, [consumables]);

  useEffect(() => {
    if (defaultProjectId) {
      setProjectId(defaultProjectId);
    } else if (projects && projects.length > 0 && !projectId) {
      setProjectId(projects[0].id);
    }
  }, [defaultProjectId, projects, open]);

  const handleSelectPreset = (item: (typeof consumables)[0], chosenQty?: number) => {
    setSelectedPreset(item.name);
    setMaterialName(item.name);
    setQuantity(String(chosenQty || item.defaultQty));
    setUnit(item.unit);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      toast({ title: "Please select a project", variant: "destructive" });
      return;
    }
    if (!materialName.trim()) {
      toast({ title: "Material name required", variant: "destructive" });
      return;
    }
    const qty = parseFloat(quantity);
    if (!qty || qty <= 0) {
      toast({ title: "Valid quantity required", variant: "destructive" });
      return;
    }

    setIsSubmitting(true);
    try {
      const urgentTag = isUrgent ? "[URGENT] " : "";
      const payload = {
        projectId,
        title: `${urgentTag}${materialName.trim()}`,
        quantity: qty,
        unit,
        priority: isUrgent ? "urgent" : "medium",
        requiredByDate: requiredDate || undefined,
        budgetItemId: budgetItemId ? Number(budgetItemId) : undefined,
        description: notes.trim()
          ? `${notes.trim()} • Required by: ${requiredDate}`
          : `Required by site: ${requiredDate}`,
      };
      const result = await offlineFetch("/api/material-requests", {
        method: "POST",
        body: payload,
        label: `Material Indent: ${materialName.trim()} (${qty} ${unit})`,
      });

      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Failed to raise material request");
      }

      if (result.queued) {
        toast({
          title: "Saved Offline",
          description: "Material request queued and will sync automatically when online.",
        });
      } else {
        queryClient.invalidateQueries();
        toast({
          title: "Material Request Raised",
          description: `${qty} ${unit} of ${materialName} requested for ${requiredDate}.`,
        });
      }

      onOpenChange(false);
      setMaterialName("");
      setQuantity("");
      setNotes("");
      setIsUrgent(false);
    } catch (err: any) {
      toast({
        title: "Failed to raise request",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden sm:rounded-2xl max-h-[90vh] flex flex-col">
        <div className="bg-blue-950 text-white p-4 shrink-0">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-blue-500/20 text-blue-400 border border-blue-500/30">
              <ShoppingCart className="w-4 h-4" />
            </span>
            <div>
              <DialogTitle className="text-base font-bold text-white">
                {siteLabel} {materialLabel} Requisition
              </DialogTitle>
              <DialogDescription className="text-xs text-blue-200">
                Raise {materialLabel.toLowerCase()} indent to procurement &amp; store
              </DialogDescription>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto flex-1 min-h-0">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Target {siteLabel}</Label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full h-9 px-3 rounded-lg border text-xs font-medium bg-background"
            >
              {(projects || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {costHeads.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{terminology.boqLabel || "BOQ"} / Trade Cost Head (Optional)</Label>
              <select
                value={budgetItemId}
                onChange={(e) => setBudgetItemId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border text-xs font-medium bg-background"
              >
                <option value="">General / Auto-Allocate</option>
                {costHeads.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.costCode} — {c.description}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 1-Tap Visual Consumable Catalog */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <span>📦 1-Tap {siteLabel} {materialLabel}</span>
              </Label>
              <span className="text-[10px] text-muted-foreground">Tap preset to fill</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {consumables.map((item) => {
                const isSelected = selectedPreset === item.name;
                return (
                  <div
                    key={item.name}
                    onClick={() => handleSelectPreset(item)}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between text-left ${
                      isSelected
                        ? "bg-blue-500/10 border-blue-500 text-blue-900 dark:text-blue-200 ring-1 ring-blue-500 shadow-2xs"
                        : "bg-card border-border hover:bg-muted/40 text-foreground"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1 mb-1.5">
                      <span className="text-base leading-none">{item.icon}</span>
                      <span className="text-[10px] font-mono font-bold text-muted-foreground">{item.unit}</span>
                    </div>
                    <span className="text-xs font-bold leading-tight line-clamp-1 mb-1.5">{item.name}</span>
                    <div className="flex items-center gap-1 mt-auto">
                      {item.quickOptions.map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectPreset(item, qty);
                          }}
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md transition-colors ${
                            isSelected && quantity === String(qty)
                              ? "bg-blue-600 text-white"
                              : "bg-muted text-foreground hover:bg-muted-foreground/20"
                          }`}
                        >
                          +{qty}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <Label className="text-xs font-semibold">Item / Material Name *</Label>
            <Input
              placeholder={`e.g. ${consumables[0]?.name || "Enter item specification"}`}
              value={materialName}
              onChange={(e) => {
                setMaterialName(e.target.value);
                setSelectedPreset("");
              }}
              className="h-9 text-xs"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Quantity *</Label>
              <Input
                type="number"
                step="any"
                placeholder="e.g. 50"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="h-9 text-xs font-mono font-bold"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Unit of Measure</Label>
              <Input
                placeholder="Bags, MT, Boxes, Sq.m"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-9 text-xs"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Required at Site By</Label>
            <Input
              type="date"
              value={requiredDate}
              onChange={(e) => setRequiredDate(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          {/* Urgent Switch Button */}
          <div className="flex items-center justify-between p-2.5 rounded-xl border bg-muted/30">
            <div className="flex items-center gap-2">
              <Flame className={`w-4 h-4 ${isUrgent ? "text-rose-600 animate-pulse" : "text-muted-foreground"}`} />
              <div>
                <p className="text-xs font-bold text-foreground">Critical Delivery</p>
                <p className="text-[10px] text-muted-foreground">Flags priority in procurement queue</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsUrgent(!isUrgent)}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                isUrgent
                  ? "bg-rose-600 text-white shadow-xs"
                  : "bg-muted text-muted-foreground border"
              }`}
            >
              {isUrgent ? "URGENT" : "Normal"}
            </button>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Location / Delivery Notes</Label>
            <Textarea
              rows={2}
              placeholder="e.g. Unload at Tower B ground floor staging area..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="text-xs"
            />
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
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
            >
              {isSubmitting ? "Submitting..." : "Send Indent"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
