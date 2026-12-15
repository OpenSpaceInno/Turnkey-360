import { formatMoney } from "@/lib/currency";
import { useState, useMemo } from "react";
import {
  useListMaterialRequests,
  useListPurchaseOrders,
  useListMaterials,
} from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuickMaterialRequestDialog } from "@/components/field/QuickMaterialRequestDialog";
import { useMobileProject } from "@/components/layout/mobile/MobileProjectContext";
import { Plus, Search, ShoppingCart, Package, Warehouse, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileProcurementPageProps {
  defaultTab?: "requests" | "orders" | "stock";
}

export default function MobileProcurementPage({
  defaultTab = "requests",
}: MobileProcurementPageProps) {
  const { activeProjectId } = useMobileProject();
  const [tab, setTab] = useState<string>(defaultTab);
  const [search, setSearch] = useState("");
  const [mrDialogOpen, setMrDialogOpen] = useState(false);

  const { data: mrs = [], isLoading: loadingMrs } = useListMaterialRequests();
  const { data: pos = [], isLoading: loadingPos } = useListPurchaseOrders();
  const { data: materials = [], isLoading: loadingMaterials } = useListMaterials();

  const q = search.trim().toLowerCase();

  const filteredMrs = useMemo(
    () =>
      (Array.isArray(mrs) ? mrs : []).filter(
        (m: any) =>
          !q ||
          (m.title || "").toLowerCase().includes(q) ||
          (m.projectName || "").toLowerCase().includes(q)
      ),
    [mrs, q]
  );

  const filteredPos = useMemo(
    () =>
      (Array.isArray(pos) ? pos : []).filter(
        (po: any) =>
          !q ||
          (po.poNumber || "").toLowerCase().includes(q) ||
          (po.vendorName || "").toLowerCase().includes(q) ||
          (po.projectName || "").toLowerCase().includes(q)
      ),
    [pos, q]
  );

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
            Materials &amp; Store
          </h1>
          <p className="text-xs text-muted-foreground">
            Site indents, purchase orders, and stock levels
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
          placeholder="Search items, PO#, vendor, or site..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10 bg-muted/40 rounded-xl text-sm border-border"
        />
      </div>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="grid grid-cols-3 w-full h-10 rounded-xl bg-muted/60 p-1">
          <TabsTrigger value="requests" className="rounded-lg text-xs font-semibold gap-1">
            <ShoppingCart className="w-3.5 h-3.5" />
            Indents ({filteredMrs.length})
          </TabsTrigger>
          <TabsTrigger value="orders" className="rounded-lg text-xs font-semibold gap-1">
            <Package className="w-3.5 h-3.5" />
            POs ({filteredPos.length})
          </TabsTrigger>
          <TabsTrigger value="stock" className="rounded-lg text-xs font-semibold gap-1">
            <Warehouse className="w-3.5 h-3.5" />
            Stock ({filteredStock.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="requests" className="space-y-2 mt-3">
          {loadingMrs ? (
            <div className="p-8 text-center text-xs text-muted-foreground">Loading material requests...</div>
          ) : filteredMrs.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border">
              No material requests found.
            </div>
          ) : (
            filteredMrs.map((mr: any) => (
              <Card key={mr.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className="p-3.5 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-bold text-foreground truncate">{mr.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {mr.projectName || `Project #${mr.projectId}`} · {mr.quantity} {mr.unit}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                    {(mr.status || "pending").replace(/_/g, " ")}
                  </Badge>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="orders" className="space-y-2 mt-3">
          {loadingPos ? (
            <div className="p-8 text-center text-xs text-muted-foreground">Loading purchase orders...</div>
          ) : filteredPos.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground bg-card rounded-2xl border">
              No purchase orders found.
            </div>
          ) : (
            filteredPos.map((po: any) => (
              <Card key={po.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className="p-3.5 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-bold text-primary">
                        {po.poNumber || `PO-${po.id}`}
                      </span>
                      <span className="text-xs font-bold text-foreground truncate">
                        · {po.vendorName || "Vendor"}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {po.projectName || `Project #${po.projectId}`} · {formatMoney(po.totalAmount)}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                    {(po.status || "issued").replace(/_/g, " ")}
                  </Badge>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="stock" className="space-y-2 mt-3">
          {loadingMaterials ? (
            <div className="p-8 text-center text-xs text-muted-foreground">Loading stock levels...</div>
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
                        {mat.category || "Material"} · Min {minStock} {mat.unit}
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
