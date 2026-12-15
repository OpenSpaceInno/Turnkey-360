import React, { useState, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import {
  MapPin,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Plus,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  Trash2,
  X,
  Layers,
  Wrench,
  Zap,
  Flame,
  ShieldAlert,
  Paintbrush,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export interface DrawingPinItem {
  pin: {
    id: number;
    documentId: number;
    punchListItemId: number;
    projectId: number;
    xPercent: string;
    yPercent: string;
    trade: string;
    pinNumber: number | null;
  };
  punch: {
    id: number;
    title: string;
    description: string | null;
    category: string;
    priority: string;
    status: string;
    dueDate: string | null;
  } | null;
  creatorName: string | null;
}

interface DrawingViewerWithPinsProps {
  documentId: number;
  projectId: number;
  documentTitle?: string;
  fileUrl?: string | null;
  canEdit?: boolean;
}

const TRADES = [
  { id: "Civil", label: "Civil", icon: Wrench, color: "bg-orange-500" },
  { id: "MEP", label: "MEP", icon: Flame, color: "bg-blue-500" },
  { id: "Electrical", label: "Electrical", icon: Zap, color: "bg-yellow-500" },
  { id: "HVAC", label: "HVAC", icon: Flame, color: "bg-cyan-500" },
  { id: "Finishing", label: "Finishing", icon: Paintbrush, color: "bg-purple-500" },
  { id: "Safety", label: "Safety", icon: ShieldAlert, color: "bg-red-500" },
];

export function DrawingViewerWithPins({
  documentId,
  projectId,
  documentTitle = "Architectural Floor Plan",
  fileUrl,
  canEdit = true,
}: DrawingViewerWithPinsProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);

  // Viewer state
  const [zoom, setZoom] = useState(1);
  const [isDropMode, setIsDropMode] = useState(false);
  const [selectedTradeFilter, setSelectedTradeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Selected Pin modal/drawer
  const [activePin, setActivePin] = useState<DrawingPinItem | null>(null);

  // New Pin Creation state
  const [newPinCoords, setNewPinCoords] = useState<{ x: number; y: number } | null>(null);
  const [newPinOpen, setNewPinOpen] = useState(false);
  const [pinTitle, setPinTitle] = useState("");
  const [pinDescription, setPinDescription] = useState("");
  const [pinTrade, setPinTrade] = useState("Civil");
  const [pinPriority, setPinPriority] = useState("medium");
  const [isSubmittingPin, setIsSubmittingPin] = useState(false);

  // Query pins for this document
  const { data: pins = [], isLoading } = useQuery<DrawingPinItem[]>({
    queryKey: ["drawing_pins", documentId],
    queryFn: async () => {
      const res = await fetch(`/api/drawings/${documentId}/pins`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load drawing pins");
      return res.json();
    },
    enabled: !!documentId,
  });

  // Filtered Pins
  const filteredPins = useMemo(() => {
    return pins.filter((item) => {
      const matchTrade =
        selectedTradeFilter === "all" ||
        item.pin.trade.toLowerCase() === selectedTradeFilter.toLowerCase();
      const punchStatus = item.punch?.status || "open";
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "open" && punchStatus !== "closed" && punchStatus !== "resolved") ||
        (statusFilter === "resolved" && (punchStatus === "closed" || punchStatus === "resolved"));
      return matchTrade && matchStatus;
    });
  }, [pins, selectedTradeFilter, statusFilter]);

  // Handle plan click
  const handlePlanClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDropMode || !canEdit) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const xPercent = (clickX / rect.width) * 100;
    const yPercent = (clickY / rect.height) * 100;

    setNewPinCoords({
      x: Math.max(1, Math.min(99, Number(xPercent.toFixed(2)))),
      y: Math.max(1, Math.min(99, Number(yPercent.toFixed(2)))),
    });
    setNewPinOpen(true);
    setIsDropMode(false);
  };

  // Submit new pin
  const handleCreatePin = async () => {
    if (!newPinCoords || !pinTitle.trim()) {
      toast({ title: "Snag title required", variant: "destructive" });
      return;
    }

    setIsSubmittingPin(true);
    try {
      const res = await fetch(`/api/drawings/${documentId}/pins`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          projectId,
          xPercent: newPinCoords.x,
          yPercent: newPinCoords.y,
          trade: pinTrade,
          title: pinTitle.trim(),
          description: pinDescription.trim() || undefined,
          priority: pinPriority,
        }),
      });

      if (!res.ok) throw new Error("Failed to drop pin");

      toast({
        title: "Snag Pin Placed",
        description: `Pin placed at (${newPinCoords.x}%, ${newPinCoords.y}%) for ${pinTrade}`,
      });

      queryClient.invalidateQueries({ queryKey: ["drawing_pins", documentId] });
      queryClient.invalidateQueries({ queryKey: ["punch_list"] });
      setNewPinOpen(false);
      setPinTitle("");
      setPinDescription("");
    } catch (err: any) {
      toast({ title: "Error creating pin", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmittingPin(false);
    }
  };

  // Resolve snag
  const handleResolveSnag = async (pinItem: DrawingPinItem) => {
    if (!pinItem.punch) return;
    try {
      const res = await fetch(`/api/punch-list-items/${pinItem.punch.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: "resolved" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Failed to resolve snag");
      }

      toast({ title: "Snag Marked as Resolved" });
      queryClient.invalidateQueries({ queryKey: ["drawing_pins", documentId] });
      queryClient.invalidateQueries({ queryKey: ["punch_list"] });
      queryClient.invalidateQueries({
        predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).includes("/api/punch-list-items"),
      });
      setActivePin(null);
    } catch (err: any) {
      toast({ title: "Resolution failed", description: err.message, variant: "destructive" });
    }
  };

  // Delete pin
  const handleDeletePin = async (pinId: number) => {
    try {
      const res = await fetch(`/api/drawing-pins/${pinId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to delete pin");

      toast({ title: "Pin removed from sheet" });
      queryClient.invalidateQueries({ queryKey: ["drawing_pins", documentId] });
      setActivePin(null);
    } catch (err: any) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    }
  };

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* ── Control Header & Filters ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2 bg-muted/40 rounded-xl border border-border/60">
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge variant="outline" className="text-xs font-mono font-bold bg-background">
            <Layers className="w-3.5 h-3.5 mr-1 text-primary" />
            {pins.length} Snags Pinned
          </Badge>

          {/* Trade Filter */}
          <div className="flex items-center gap-1 overflow-x-auto py-0.5">
            <Button
              size="sm"
              variant={selectedTradeFilter === "all" ? "default" : "outline"}
              className="h-7 text-[11px] px-2.5 rounded-lg"
              onClick={() => setSelectedTradeFilter("all")}
            >
              All Trades
            </Button>
            {TRADES.map((t) => (
              <Button
                key={t.id}
                size="sm"
                variant={selectedTradeFilter === t.id ? "default" : "outline"}
                className="h-7 text-[11px] px-2.5 rounded-lg gap-1"
                onClick={() => setSelectedTradeFilter(t.id)}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${t.color}`} />
                {t.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5">
          {/* Zoom controls */}
          <div className="flex items-center border rounded-lg bg-background p-0.5 shadow-2xs">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            <span className="text-[11px] font-mono px-1.5 font-medium">{Math.round(zoom * 100)}%</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setZoom(1)}
              title="Reset Zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
          </div>

          {canEdit && (
            <Button
              size="sm"
              variant={isDropMode ? "destructive" : "default"}
              className="h-8 text-xs font-semibold rounded-lg gap-1.5 shadow-xs"
              onClick={() => setIsDropMode(!isDropMode)}
            >
              <MapPin className="w-3.5 h-3.5" />
              {isDropMode ? "Cancel Drop" : "Drop Pin"}
            </Button>
          )}
        </div>
      </div>

      {isDropMode && (
        <div className="flex items-center justify-between p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-medium animate-pulse">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-amber-600" />
            <span>Pin-Drop Active: Click anywhere on the floor plan sheet to place a snag location</span>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 text-[11px] px-2 text-amber-700"
            onClick={() => setIsDropMode(false)}
          >
            Cancel
          </Button>
        </div>
      )}

      {/* ── Main Canvas Viewport ── */}
      <div
        ref={containerRef}
        className="relative flex-1 overflow-auto rounded-xl border border-border/80 bg-slate-900/5 dark:bg-slate-950/40 p-4 min-h-[420px] flex items-center justify-center select-none"
      >
        <div
          onClick={handlePlanClick}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: "center center",
            transition: "transform 0.15s ease-out",
          }}
          className={`relative max-w-full rounded-lg shadow-sm border border-border/80 bg-white dark:bg-slate-900 overflow-hidden ${
            isDropMode ? "cursor-crosshair ring-2 ring-amber-500 ring-offset-2" : "cursor-default"
          }`}
        >
          {/* Plan Sheet Graphic (Uploaded drawing image or crisp Architectural Schematic SVG) */}
          {fileUrl && (fileUrl.startsWith("data:image/") || /\.(png|jpe?g|webp|heic|heif)$/i.test(fileUrl)) ? (
            <ResolvedImage
              src={fileUrl}
              alt={documentTitle}
              className="w-full max-w-[850px] object-contain pointer-events-none block"
            />
          ) : (
            /* Neutral CAD / PDF Blueprint Sheet Canvas (no domain-specific labels) */
            <div className="w-[780px] max-w-full aspect-[3/2] bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 relative flex flex-col items-center justify-center p-6 text-center pointer-events-none select-none">
              <div
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
                  backgroundSize: "32px 32px",
                }}
              />
              <Layers className="w-10 h-10 text-primary/60 mb-2 relative z-0" />
              <p className="text-sm font-bold text-foreground relative z-0">{documentTitle}</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-md relative z-0">
                {fileUrl
                  ? "Vector / PDF sheet canvas ready for interactive defect pin placement. Use the Download button above to inspect the full-resolution source asset."
                  : "Blueprint coordinate sheet ready for interactive defect pin placement."}
              </p>
            </div>
          )}

          {/* ── Render Pinned Snags ── */}
          {filteredPins.map((item) => {
            const x = Number(item.pin.xPercent);
            const y = Number(item.pin.yPercent);
            const status = item.punch?.status || "open";
            const isResolved = status === "resolved" || status === "closed";
            const isCritical = item.punch?.priority === "critical" || item.punch?.priority === "high";

            let pinColor = "bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/30";
            if (isResolved) {
              pinColor = "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/30";
            } else if (status === "in_progress") {
              pinColor = "bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/30";
            }

            return (
              <button
                key={item.pin.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActivePin(item);
                }}
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  transform: "translate(-50%, -100%)",
                }}
                className={`absolute group z-10 flex flex-col items-center transition-transform hover:scale-125 focus:outline-none`}
                title={`${item.punch?.title || "Snag"} (${item.pin.trade})`}
              >
                {/* Pin Badge Bubble */}
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[11px] shadow-lg border-2 border-white ring-1 ring-black/10 transition-all ${pinColor} ${
                    !isResolved && isCritical ? "animate-bounce" : ""
                  }`}
                >
                  {isResolved ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <span>{item.pin.pinNumber || "!"}</span>
                  )}
                </div>

                {/* Pin Stem Indicator */}
                <div className="w-0.5 h-2 bg-slate-800 dark:bg-white/80 rounded-b shadow-xs" />

                {/* Floating Tooltip Label */}
                <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full mb-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] whitespace-nowrap pointer-events-none shadow-md z-20">
                  {item.punch?.title || "Snag"} ({item.pin.trade})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Active Pin Detail Dialog ── */}
      {activePin && (
        <Dialog open={!!activePin} onOpenChange={(open) => !open && setActivePin(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <div className="flex items-center justify-between gap-2 pr-6">
                <Badge variant="outline" className="text-xs font-mono">
                  Pin #{activePin.pin.pinNumber || activePin.pin.id}
                </Badge>
                <Badge
                  variant={
                    activePin.punch?.status === "resolved" || activePin.punch?.status === "closed"
                      ? "default"
                      : activePin.punch?.priority === "critical"
                      ? "destructive"
                      : "secondary"
                  }
                  className="capitalize"
                >
                  {activePin.punch?.status?.replace("_", " ") || "Open"}
                </Badge>
              </div>
              <DialogTitle className="text-base font-bold text-foreground">
                {activePin.punch?.title}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Trade: {activePin.pin.trade} • Coordinates: ({activePin.pin.xPercent}%, {activePin.pin.yPercent}%)
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 rounded-lg bg-muted/50 border space-y-1">
                <p className="font-semibold text-foreground">Defect Description:</p>
                <p className="text-muted-foreground">
                  {activePin.punch?.description || "No detailed description logged."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg border bg-card">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold">Priority</span>
                  <p className="font-semibold capitalize text-foreground">{activePin.punch?.priority || "Medium"}</p>
                </div>
                <div className="p-2.5 rounded-lg border bg-card">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold">Logged By</span>
                  <p className="font-semibold text-foreground">{activePin.creatorName || "Site Engineer"}</p>
                </div>
              </div>
            </div>

            <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-destructive hover:bg-destructive/10"
                onClick={() => handleDeletePin(activePin.pin.id)}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" /> Remove Pin
              </Button>

              <div className="flex items-center gap-1.5">
                {activePin.punch?.status !== "resolved" && activePin.punch?.status !== "closed" && (
                  <Button
                    size="sm"
                    className="text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => handleResolveSnag(activePin)}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => setActivePin(null)}>
                  Close
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ── Drop New Pin Form Modal ── */}
      <Dialog open={newPinOpen} onOpenChange={setNewPinOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <MapPin className="w-4 h-4 text-primary" /> Drop Snag Pin on Sheet
            </DialogTitle>
            <DialogDescription className="text-xs">
              Location: ({newPinCoords?.x}%, {newPinCoords?.y}%) on {documentTitle}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1 text-xs">
            <div className="space-y-1">
              <Label htmlFor="pin-title">Snag Summary / Defect Title *</Label>
              <Input
                id="pin-title"
                placeholder="e.g., Unsealed conduit junction box above ceiling grid"
                value={pinTitle}
                onChange={(e) => setPinTitle(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="pin-trade">Trade Sub-contract *</Label>
                <Select value={pinTrade} onValueChange={setPinTrade}>
                  <SelectTrigger id="pin-trade" className="h-8 text-xs">
                    <SelectValue placeholder="Select trade" />
                  </SelectTrigger>
                  <SelectContent>
                    {TRADES.map((t) => (
                      <SelectItem key={t.id} value={t.id} className="text-xs">
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="pin-priority">Severity / Priority</Label>
                <Select value={pinPriority} onValueChange={setPinPriority}>
                  <SelectTrigger id="pin-priority" className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low" className="text-xs">Low</SelectItem>
                    <SelectItem value="medium" className="text-xs">Medium</SelectItem>
                    <SelectItem value="high" className="text-xs">High</SelectItem>
                    <SelectItem value="critical" className="text-xs">Critical (Hold)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="pin-desc">Observations &amp; Rectification Notes</Label>
              <Input
                id="pin-desc"
                placeholder="Specify precise re-work needed before next inspection..."
                value={pinDescription}
                onChange={(e) => setPinDescription(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setNewPinOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isSubmittingPin}
              onClick={handleCreatePin}
              className="gap-1.5 font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              {isSubmittingPin ? "Placing Pin..." : "Confirm & Place Pin"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export default DrawingViewerWithPins;
