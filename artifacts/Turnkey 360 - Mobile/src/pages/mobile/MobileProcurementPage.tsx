import { useState, useMemo } from "react";
import {
  useListMaterialRequests,
  useListPurchaseOrders,
  useListMaterials,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuickMaterialRequestDialog } from "@/components/field/QuickMaterialRequestDialog";
import { ProcurementPipelinePanel } from "@/components/field/ProcurementPipelinePanel";
import { useMobileProject } from "@/components/layout/mobile/MobileProjectContext";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Plus, Search, ShoppingCart, Package, Warehouse, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileProcurementPageProps {
  defaultTab?: "requests" | "orders" | "stock";
}

export default function MobileProcurementPage({
  defaultTab = "requests",
}: MobileProcurementPageProps) {
  const { activeProjectId } = useMobileProject();
  const { terminology } = useTenantConfig();
  const materialLabel = terminology.materialLabel || "Materials";
  const siteLabel = terminology.siteLabel || "Site";

  const [tab, setTab] = useState<string>(defaultTab);
  const [search, setSearch] = useState("");
  const [mrDialogOpen, setMrDialogOpen] = useState(false);

  const { data: mrs = [], isLoading: loadingMrs, isError: mrsError, refetch: refetchMrs } = useListMaterialRequests();
  const { data: pos = [], isLoading: loadingPos, isError: posError, refetch: refetchPos } = useListPurchaseOrders();
  const { data: materials = [], isLoading: loadingMaterials, isError: matError, refetch: refetchMats } = useListMaterials();

  const q = search.trim().toLowerCase();

  const filteredStock = useMemo(
    () =>
      (Array.isArray(materials) ? materials : []).filter(
        (mat: any) =>
          !q ||
          (mat.name || "").toLowerCase().includes(q) ||
          (mat.category || "").toLowerCase().includes(q)
      ),
    [materials, q]
  );

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">
            {materialLabel} &amp; Store
          </h1>
          <p className="text-xs text-muted-foreground">
            {siteLabel} indents, purchase orders, and stock levels
          </p>
        </div>

        <Button
          size="sm"
          className="h-9 rounded-xl px-3 text-xs font-semibold gap-1"
          onClick={() => setMrDialogOpen(true)}
        >
          <Plus className="w-4 h-4" /> Indent
        </Button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={`Search items, PO#, vendor, or ${siteLabel.toLowerCase()}...`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10 bg-muted/40 rounded-xl text-sm border-border"
        />
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="grid grid-cols-3 w-full h-10 rounded-xl bg-muted/60 p-1">
          <TabsTrigger value="requests" className="rounded-lg text-xs font-semibold gap-1">
            <ShoppingCart className="w-3.5 h-3.5" />
            Indents ({Array.isArray(mrs) ? mrs.length : 0})
          </TabsTrigger>
          <TabsTrigger value="orders" className="rounded-lg text-xs font-semibold gap-1">
            <Package className="w-3.5 h-3.5" />
            POs ({Array.isArray(pos) ? pos.length : 0})
          </TabsTrigger>
          <TabsTrigger value="stock" className="rounded-lg text-xs font-semibold gap-1">
            <Warehouse className="w-3.5 h-3.5" />
            Stock ({filteredStock.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="mt-3">
          {mrsError ? (
            <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
              <p>Failed to load {materialLabel.toLowerCase()} requests.</p>
              <Button size="sm" variant="outline" onClick={() => void refetchMrs()}>Retry</Button>
            </div>
          ) : (
            <ProcurementPipelinePanel
              mode="indents"
              materialRequests={Array.isArray(mrs) ? mrs : []}
              isLoading={loadingMrs}
              searchQuery={search}
            />
          )}
        </TabsContent>

        <TabsContent value="orders" className="mt-3">
          {posError ? (
            <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
              <p>Failed to load purchase orders.</p>
              <Button size="sm" variant="outline" onClick={() => void refetchPos()}>Retry</Button>
            </div>
          ) : (
            <ProcurementPipelinePanel
              mode="orders"
              purchaseOrders={Array.isArray(pos) ? pos : []}
              isLoading={loadingPos}
              searchQuery={search}
            />
          )}
        </TabsContent>

        <TabsContent value="stock" className="space-y-2 mt-3">
          {loadingMaterials ? (
            <div className="p-8 text-center text-xs text-muted-foreground">Loading stock levels...</div>
          ) : matError ? (
            <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
              <p>Failed to load store inventory.</p>
              <Button size="sm" variant="outline" onClick={() => void refetchMats()}>Retry</Button>
            </div>
          ) : filteredStock.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border">
              No stock items found.
            </div>
          ) : (
            filteredStock.map((mat: any) => {
              const onHand = Number(mat.quantityOnHand ?? 0);
              const minStock = Number(mat.minimumStock ?? 0);
              const isLow = minStock > 0 && onHand <= minStock;
              return (
                <Card
                  key={mat.id}
                  className={cn(
                    "rounded-xl border bg-card shadow-2xs",
                    isLow ? "border-amber-400/70 bg-amber-50/30" : "border-border/80"
                  )}
                >
                  <CardContent className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-foreground truncate flex items-center gap-1.5">
                        {isLow && <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        <span className="truncate">{mat.name}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {mat.category || materialLabel} · Min {minStock} {mat.unit}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-mono text-sm font-black text-foreground">
                        {onHand}
                      </span>
                      <span className="text-[10px] text-muted-foreground block">{mat.unit}</span>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>
      </Tabs>

      {mrDialogOpen && (
        <QuickMaterialRequestDialog
          open={mrDialogOpen}
          onOpenChange={setMrDialogOpen}
          defaultProjectId={activeProjectId}
        />
      )}
    </div>
  );
}
