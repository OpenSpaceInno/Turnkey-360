import React, { useState, useEffect } from "react";
import {
  Layers,
  Box,
  Eye,
  CheckCircle2,
  AlertCircle,
  Wind,
  Zap,
  Flame,
  Maximize2,
  Building,
  Info,
  MapPin,
  Compass,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { getTenantLocale } from "@/lib/currency";

interface MetricDef {
  key: "metric1" | "metric2" | "metric3" | "metric4";
  label: string;
  unit: string;
  layerKey: "architectural" | "mepHvac" | "mepElectrical" | "fireProtection" | "furniture";
  color: "blue" | "amber" | "red" | "purple";
}

interface LayerDef {
  key: "architectural" | "mepHvac" | "mepElectrical" | "fireProtection" | "furniture";
  label: string;
}

interface Zone {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  areaSqft: number;
  finishSpec: string;
  telemetry?: {
    metric1: number | string;
    metric2: number | string;
    metric3: number | string;
    metric4: number | string;
  };
  mep: {
    lightsCount: number;
    hvacTr: number;
    sprinklersCount: number;
    smokeDetectors: number;
  };
  snagCount: number;
  inspectionStatus: string;
}

interface BimData {
  projectId: number;
  domainKey?: string;
  modelTitle?: string;
  badgeLabel?: string;
  buildingName: string;
  floorLevel: string;
  areaUnitLabel?: string;
  metricDefinitions?: MetricDef[];
  layers?: LayerDef[];
  totalFloorAreaSqft: number;
  zones: Zone[];
}

const DEFAULT_LAYERS: LayerDef[] = [
  { key: "architectural", label: "Walls & Enclosures" },
  { key: "mepHvac", label: "HVAC / Utility Runs" },
  { key: "mepElectrical", label: "Electrical & Power" },
  { key: "fireProtection", label: "Safety & Fire Systems" },
  { key: "furniture", label: "Fixtures & Equipment" },
];

const DEFAULT_METRICS: MetricDef[] = [
  { key: "metric1", label: "HVAC Capacity", unit: "TR", layerKey: "mepHvac", color: "blue" },
  { key: "metric2", label: "Light Points", unit: "Fixtures", layerKey: "mepElectrical", color: "amber" },
  { key: "metric3", label: "Sprinklers", unit: "Heads", layerKey: "fireProtection", color: "red" },
  { key: "metric4", label: "Smoke Detectors", unit: "Sensors", layerKey: "fireProtection", color: "purple" },
];

export function BimSpaceViewer({ projectId }: { projectId: number }) {
  const { toast } = useToast();
  const [bimData, setBimData] = useState<BimData | null>(null);
  const [loadingBim, setLoadingBim] = useState(true);
  const [bimError, setBimError] = useState<string | null>(null);
  const [selectedZone, setSelectedZone] = useState<Zone | null>(null);
  const [layers, setLayers] = useState({
    architectural: true,
    mepHvac: true,
    mepElectrical: true,
    fireProtection: true,
    furniture: true,
  });

  const fetchBim = async () => {
    try {
      setLoadingBim(true);
      setBimError(null);
      const res = await fetch(`/api/enterprise/projects/${projectId}/bim-model`, { credentials: "include" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Failed to load space model (${res.status})`);
      }
      const json = await res.json();
      if (json.success) {
        setBimData(json.data);
        if (json.data.zones?.length > 0) {
          setSelectedZone(json.data.zones[0]);
        }
      }
    } catch (err: any) {
      setBimError(err?.message || "Unable to load BIM spatial model.");
    } finally {
      setLoadingBim(false);
    }
  };

  useEffect(() => {
    void fetchBim();
  }, [projectId]);

  const toggleLayer = (layerKey: keyof typeof layers) => {
    setLayers((prev) => ({ ...prev, [layerKey]: !prev[layerKey] }));
  };

  const layerDefs = bimData?.layers?.length ? bimData.layers : DEFAULT_LAYERS;
  const metricDefs = bimData?.metricDefinitions?.length ? bimData.metricDefinitions : DEFAULT_METRICS;
  const areaUnit = bimData?.areaUnitLabel || "sqft";

  const layerIcons: Record<LayerDef["key"], React.ReactNode> = {
    architectural: <Building className="w-3.5 h-3.5" />,
    mepHvac: <Wind className="w-3.5 h-3.5" />,
    mepElectrical: <Zap className="w-3.5 h-3.5" />,
    fireProtection: <Flame className="w-3.5 h-3.5" />,
    furniture: <Layers className="w-3.5 h-3.5" />,
  };

  return (
    <div className="space-y-6">
      {/* ─── Top Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-xl border shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {bimData?.modelTitle || "Interactive Architectural Space & Zone Navigator"}
            </h2>
            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 gap-1">
              <Box className="w-3 h-3 text-emerald-600" /> {bimData?.badgeLabel || "CAD / BIM Space Twin"}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {bimError
              ? "Space model failed to load"
              : bimData
                ? `${bimData.buildingName} • ${bimData.floorLevel} (${bimData.totalFloorAreaSqft.toLocaleString(getTenantLocale())} ${areaUnit})`
                : loadingBim
                  ? "Loading space model..."
                  : "No spatial zones configured"}
          </p>
        </div>

        {/* Dynamic Domain Layer Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {layerDefs.map((layer) => (
            <Button
              key={layer.key}
              size="sm"
              variant={layers[layer.key] ? "default" : "outline"}
              onClick={() => toggleLayer(layer.key)}
              className="text-xs h-8 px-2.5 gap-1.5"
            >
              {layerIcons[layer.key]} {layer.label}
            </Button>
          ))}
        </div>
      </div>

      {/* ─── Main CAD Floorplan & Zone Inspector ─────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* SVG Floorplan Interactive Canvas */}
        <Card className="lg:col-span-2 overflow-hidden border">
          <CardHeader className="py-2.5 px-4 bg-slate-50 border-b flex flex-row items-center justify-between">
            <span className="text-xs font-bold text-slate-700 flex items-center gap-2">
              <Compass className="w-4 h-4 text-slate-500" />
              {bimData?.floorLevel ? `${bimData.floorLevel} (Click zone to inspect)` : "Spatial Layout Blueprint (Click zone to inspect)"}
            </span>
            <span className="text-[10px] text-slate-400 font-mono">Scale 1:100 Metric</span>
          </CardHeader>
          <CardContent className="p-4 bg-slate-900/95 flex items-center justify-center min-h-[420px]">
            <div className="w-full relative aspect-[16/10] bg-slate-950 border border-slate-800 rounded-lg shadow-inner overflow-hidden">
              <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                {/* Blueprint grid */}
                <defs>
                  <pattern id="grid" width="10" height="10" patternUnits="userSpaceOnUse">
                    <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#1e293b" strokeWidth="0.5" />
                  </pattern>
                </defs>
                <rect width="100" height="100" fill="url(#grid)" />

                {/* Outer Building Boundary */}
                <rect
                  x="2"
                  y="4"
                  width="96"
                  height="92"
                  fill="none"
                  stroke="#475569"
                  strokeWidth="1.2"
                  rx="1"
                />

                {/* Render Zones */}
                {bimData?.zones.map((zone) => {
                  const isSelected = selectedZone?.id === zone.id;
                  return (
                    <g
                      key={zone.id}
                      onClick={() => setSelectedZone(zone)}
                      className="cursor-pointer transition-all"
                    >
                      {/* Zone Area Fill & Stroke */}
                      <rect
                        x={zone.x}
                        y={zone.y}
                        width={zone.width}
                        height={zone.height}
                        fill={
                          isSelected
                            ? "rgba(99, 102, 241, 0.35)"
                            : zone.snagCount > 0
                            ? "rgba(239, 68, 68, 0.12)"
                            : "rgba(30, 41, 59, 0.6)"
                        }
                        stroke={isSelected ? "#818cf8" : zone.snagCount > 0 ? "#ef4444" : "#334155"}
                        strokeWidth={isSelected ? "1.5" : "0.8"}
                        rx="1"
                      />

                      {/* Zone Name Label */}
                      <text
                        x={zone.x + 2}
                        y={zone.y + 5}
                        fill={isSelected ? "#ffffff" : "#cbd5e1"}
                        fontSize="3"
                        fontWeight="bold"
                      >
                        {zone.name}
                      </text>

                      <text
                        x={zone.x + 2}
                        y={zone.y + 9}
                        fill="#94a3b8"
                        fontSize="2.2"
                      >
                        {zone.areaSqft} sqft
                      </text>

                      {/* MEP HVAC Duct overlay */}
                      {layers.mepHvac && (
                        <line
                          x1={zone.x + 3}
                          y1={zone.y + zone.height / 2}
                          x2={zone.x + zone.width - 3}
                          y2={zone.y + zone.height / 2}
                          stroke="#38bdf8"
                          strokeWidth="0.8"
                          strokeDasharray="2,1"
                        />
                      )}

                      {/* Fire Sprinkler Icon Markers */}
                      {layers.fireProtection && (
                        <circle
                          cx={zone.x + zone.width / 2}
                          cy={zone.y + zone.height / 2}
                          r="1.2"
                          fill="#f87171"
                        />
                      )}

                      {/* Snag Alert Indicator */}
                      {zone.snagCount > 0 && (
                        <g>
                          <circle
                            cx={zone.x + zone.width - 4}
                            cy={zone.y + 4}
                            r="2"
                            fill="#dc2626"
                          />
                          <text
                            x={zone.x + zone.width - 4.8}
                            y={zone.y + 4.8}
                            fill="#ffffff"
                            fontSize="2.2"
                            fontWeight="bold"
                          >
                            !
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </CardContent>
        </Card>

        {/* Selected Zone Detail Card */}
        <Card className="lg:col-span-1">
          <CardHeader className="pb-3 border-b">
            <div className="flex justify-between items-start">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  {selectedZone ? selectedZone.name : "Select a Zone"}
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {selectedZone ? `${selectedZone.areaSqft} sqft • ${selectedZone.type}` : "Click any floor zone on the plan"}
                </CardDescription>
              </div>
              {selectedZone && (
                <Badge
                  className={`text-[10px] ${
                    selectedZone.snagCount > 0 ? "bg-red-600 text-white" : "bg-emerald-600 text-white"
                  }`}
                >
                  {selectedZone.snagCount > 0 ? `${selectedZone.snagCount} Snag Logged` : "Zero Snags"}
                </Badge>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-4 text-xs">
            {selectedZone ? (
              <>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Finishing Specification
                  </span>
                  <p className="text-slate-800 font-medium mt-1 leading-relaxed bg-slate-50 p-2.5 rounded border">
                    {selectedZone.finishSpec}
                  </p>
                </div>

                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block mb-2">
                    Zone Engineering & Telemetry Specs
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {metricDefs.map((mDef) => {
                      const rawVal = selectedZone.telemetry?.[mDef.key] ?? (
                        mDef.key === "metric1" ? selectedZone.mep.hvacTr :
                        mDef.key === "metric2" ? selectedZone.mep.lightsCount :
                        mDef.key === "metric3" ? selectedZone.mep.sprinklersCount :
                        selectedZone.mep.smokeDetectors
                      );
                      const colorStyles: Record<MetricDef["color"], { box: string; label: string; value: string }> = {
                        blue: { box: "bg-blue-50/70 border-blue-200", label: "text-blue-700", value: "text-blue-900" },
                        amber: { box: "bg-amber-50/70 border-amber-200", label: "text-amber-700", value: "text-amber-900" },
                        red: { box: "bg-red-50/70 border-red-200", label: "text-red-700", value: "text-red-900" },
                        purple: { box: "bg-purple-50/70 border-purple-200", label: "text-purple-700", value: "text-purple-900" },
                      };
                      const st = colorStyles[mDef.color];
                      const iconMap: Record<MetricDef["key"], React.ReactNode> = {
                        metric1: <Wind className="w-3 h-3" />,
                        metric2: <Zap className="w-3 h-3" />,
                        metric3: <Flame className="w-3 h-3" />,
                        metric4: <AlertCircle className="w-3 h-3" />,
                      };
                      return (
                        <div key={mDef.key} className={`p-2 rounded border ${st.box}`}>
                          <span className={`text-[10px] flex items-center gap-1 ${st.label}`}>
                            {iconMap[mDef.key]} {mDef.label}
                          </span>
                          <span className={`text-sm font-bold ${st.value}`}>
                            {rawVal} {mDef.unit}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t">
                  <div className="flex items-center justify-between text-xs text-slate-600 mb-2">
                    <span>Inspection Stage Status:</span>
                    <Badge variant="outline" className="font-semibold capitalize">
                      {selectedZone.inspectionStatus.replace("_", " ")}
                    </Badge>
                  </div>

                  <Button
                    size="sm"
                    className="w-full bg-slate-900 hover:bg-slate-800 text-white text-xs gap-1.5"
                    onClick={async () => {
                      try {
                        const res = await fetch("/api/punch-list-items", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            projectId,
                            title: `Spatial Inspection Snag — ${selectedZone.name}`,
                            description: `Logged from BIM Spatial Plan (${selectedZone.finishSpec})`,
                            category: "general",
                            priority: "medium",
                          }),
                        });
                        if (!res.ok) throw new Error("Failed to create snag item");
                        setBimData((prev) =>
                          prev
                            ? {
                                ...prev,
                                zones: prev.zones.map((z) =>
                                  z.id === selectedZone.id ? { ...z, snagCount: z.snagCount + 1 } : z
                                ),
                              }
                            : prev
                        );
                        setSelectedZone((prev) => (prev ? { ...prev, snagCount: prev.snagCount + 1 } : prev));
                        toast({
                          title: "Spatial Snag Created",
                          description: `Punch list item logged for ${selectedZone.name}.`,
                        });
                      } catch (err: any) {
                        toast({
                          title: "Failed to log snag",
                          description: err.message,
                          variant: "destructive",
                        });
                      }
                    }}
                  >
                    <MapPin className="w-3.5 h-3.5" /> Drop Inspection Snag Pin in this Zone
                  </Button>
                </div>
              </>
            ) : (
              <div className="text-center py-8 text-slate-400">
                Select a zone from the floorplan to inspect MEP specifications and quality punch points.
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
