import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useGetCurrentUser, useListProjects } from "@workspace/api-client-react";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Factory, Plus, Layers, Calendar, CheckCircle2, Trash2, Search } from "lucide-react";

const STAGES = [
  { key: "queued", label: "Queued", color: "bg-slate-500" },
  { key: "cutting", label: "CNC / Cutting", color: "bg-amber-600" },
  { key: "edge_banding", label: "Edge Banding", color: "bg-blue-600" },
  { key: "assembly", label: "Assembly / Joinery", color: "bg-indigo-600" },
  { key: "finishing", label: "Laminate / Polish", color: "bg-purple-600" },
  { key: "qc_ready", label: "QC Ready", color: "bg-teal-600" },
  { key: "dispatched", label: "Dispatched to Site", color: "bg-emerald-600" },
] as const;

export default function WorkshopProductionPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { data: user } = useGetCurrentUser();
  const { terminology, navConfig } = useTenantConfig();
  const { data: rawProjects } = useListProjects();
  const projects = Array.isArray(rawProjects) ? rawProjects : [];

  const role = (user?.activeRole as string) || "viewer";
  const canCreate = ["admin", "project_manager", "engineer", "supervisor", "storekeeper"].includes(role);
  const canUpdate = ["admin", "project_manager", "engineer", "supervisor", "qa_engineer", "storekeeper"].includes(role);
  const canDelete = ["admin", "project_manager"].includes(role);

  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    projectId: "",
    title: "",
    unitType: "modular_cabinet",
    quantity: "1",
    materialSpec: "",
    finishSpec: "",
    dueDate: "",
    notes: "",
  });

  const { data: orders = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/workshop/orders", selectedProjectFilter],
    queryFn: async () => {
      const qs = selectedProjectFilter !== "all" ? `?projectId=${encodeURIComponent(selectedProjectFilter)}` : "";
      const res = await fetch(`/api/workshop/orders${qs}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load workshop production orders");
      return parseJsonResponseSafely(res);
    },
  });

  const createOrder = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/workshop/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/workshop/orders"] });
      toast({ title: "Production Order Queued", description: "Added to workshop schedule." });
      setCreateOpen(false);
      setForm({
        projectId: projects[0]?.id ? String(projects[0].id) : "",
        title: "",
        unitType: "modular_cabinet",
        quantity: "1",
        materialSpec: "",
        finishSpec: "",
        dueDate: "",
        notes: "",
      });
    },
    onError: (err: any) => {
      toast({ title: "Create failed", description: err.message, variant: "destructive" });
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      const res = await fetch(`/api/workshop/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status }),
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/workshop/orders"] });
      toast({ title: "Production Stage Updated" });
    },
    onError: (err: any) => {
      toast({ title: "Update failed", description: err.message, variant: "destructive" });
    },
  });

  const deleteOrder = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/workshop/orders/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      return parseJsonResponseSafely(res);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/workshop/orders"] });
      toast({ title: "Production Order Removed" });
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o: any) =>
        (o.title || "").toLowerCase().includes(q) ||
        (o.orderNumber || "").toLowerCase().includes(q) ||
        (o.projectName || "").toLowerCase().includes(q) ||
        (o.materialSpec || "").toLowerCase().includes(q),
    );
  }, [orders, search]);

  const pageTitle = navConfig?.itemLabels?.workshop || "Workshop & Shopfloor Production";
  const projectSingular = terminology?.projectLabel || "Project";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetProjectId = form.projectId || (projects[0]?.id ? String(projects[0].id) : "");
    if (!targetProjectId || !form.title.trim()) {
      toast({ title: `${projectSingular} and unit title are required`, variant: "destructive" });
      return;
    }
    createOrder.mutate({
      projectId: Number(targetProjectId),
      title: form.title.trim(),
      unitType: form.unitType,
      quantity: Math.max(1, Number(form.quantity) || 1),
      materialSpec: form.materialSpec.trim() || undefined,
      finishSpec: form.finishSpec.trim() || undefined,
      dueDate: form.dueDate || undefined,
      notes: form.notes.trim() || undefined,
    });
  };

  return (
    <div className="space-y-5 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Factory className="w-6 h-6 text-primary" />
            {pageTitle}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track factory cut-lists, edge-banding, assembly, QC sign-off, and dispatch batches linked to {projectSingular.toLowerCase()}s.
          </p>
        </div>
        {canCreate && (
          <Button
            size="sm"
            className="gap-1.5"
            onClick={() => {
              if (!form.projectId && projects[0]?.id) {
                setForm((prev) => ({ ...prev, projectId: String(projects[0].id) }));
              }
              setCreateOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> New Work Order
          </Button>
        )}
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card><CardContent className="p-3.5"><p className="text-[11px] text-muted-foreground">Total Work Orders</p><p className="text-xl font-black">{orders.length}</p></CardContent></Card>
        <Card><CardContent className="p-3.5"><p className="text-[11px] text-muted-foreground">In Production</p><p className="text-xl font-black text-amber-600">{orders.filter((o) => !["qc_ready", "dispatched"].includes(o.status)).length}</p></CardContent></Card>
        <Card><CardContent className="p-3.5"><p className="text-[11px] text-muted-foreground">QC Ready</p><p className="text-xl font-black text-teal-600">{orders.filter((o) => o.status === "qc_ready").length}</p></CardContent></Card>
        <Card><CardContent className="p-3.5"><p className="text-[11px] text-muted-foreground">Dispatched</p><p className="text-xl font-black text-emerald-600">{orders.filter((o) => o.status === "dispatched").length}</p></CardContent></Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
          <Input
            placeholder="Search order no, item, board/material spec..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>
        <select
          value={selectedProjectFilter}
          onChange={(e) => setSelectedProjectFilter(e.target.value)}
          className="h-9 px-3 rounded-lg border bg-background text-xs font-medium min-w-[200px]"
        >
          <option value="all">All {projectSingular}s</option>
          {projects.map((p: any) => (
            <option key={p.id} value={String(p.id)}>{p.name}</option>
          ))}
        </select>
      </div>

      {/* Orders Grid */}
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading workshop schedule...</p>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center space-y-2">
            <Layers className="w-8 h-8 mx-auto text-muted-foreground/50" />
            <p className="text-sm font-semibold">No Workshop Orders Yet</p>
            <p className="text-xs text-muted-foreground">
              Queue a joinery, modular cabinet, metal fabrication, or prefab work order for your active {projectSingular.toLowerCase()}.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((order: any) => {
            const stageMeta = STAGES.find((s) => s.key === order.status) || STAGES[0];
            return (
              <Card key={order.id} className="border-border/80">
                <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[10px] font-bold text-primary">{order.orderNumber}</span>
                    <CardTitle className="text-sm font-bold truncate mt-0.5">{order.title}</CardTitle>
                    <p className="text-[11px] text-muted-foreground truncate">{order.projectName}</p>
                  </div>
                  <Badge className={`text-[10px] text-white shrink-0 ${stageMeta.color}`}>{stageMeta.label}</Badge>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-muted/40 p-2 rounded-lg">
                    <div><span className="text-muted-foreground">Type:</span> <strong className="capitalize">{(order.unitType || "").replace(/_/g, " ")}</strong></div>
                    <div><span className="text-muted-foreground">Qty:</span> <strong>{order.quantity}</strong></div>
                    {order.materialSpec && <div className="col-span-2 truncate"><span className="text-muted-foreground">Core:</span> <strong>{order.materialSpec}</strong></div>}
                    {order.finishSpec && <div className="col-span-2 truncate"><span className="text-muted-foreground">Finish:</span> <strong>{order.finishSpec}</strong></div>}
                    {order.dueDate && (
                      <div className="col-span-2 flex items-center gap-1 text-muted-foreground">
                        <Calendar className="w-3 h-3" /> Target Dispatch: <strong>{order.dueDate}</strong>
                      </div>
                    )}
                  </div>

                  {canUpdate && (
                    <div className="flex items-center gap-2">
                      <select
                        value={order.status}
                        onChange={(e) => updateStatus.mutate({ id: order.id, status: e.target.value })}
                        className="flex-1 h-8 px-2 rounded-md border bg-background text-[11px] font-medium"
                      >
                        {STAGES.map((st) => (
                          <option key={st.key} value={st.key}>{st.label}</option>
                        ))}
                      </select>
                      {order.status !== "dispatched" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-[11px] gap-1"
                          onClick={() => updateStatus.mutate({ id: order.id, status: "dispatched" })}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Dispatch
                        </Button>
                      )}
                      {canDelete && (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => deleteOrder.mutate(order.id)}
                          title="Delete Order"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">New Workshop Production Order</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs">{projectSingular} *</Label>
              <select
                value={form.projectId}
                onChange={(e) => setForm({ ...form, projectId: e.target.value })}
                required
                className="w-full h-9 px-2.5 rounded-md border bg-background text-xs"
              >
                <option value="">Select {projectSingular}</option>
                {projects.map((p: any) => (
                  <option key={p.id} value={String(p.id)}>{p.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Work Order / Assembly Title *</Label>
              <Input
                placeholder="e.g. Master Bedroom Sliding Wardrobe — 3 Bay"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
                className="h-9 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Unit Type</Label>
                <select
                  value={form.unitType}
                  onChange={(e) => setForm({ ...form, unitType: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-md border bg-background text-xs"
                >
                  <option value="modular_cabinet">Modular Cabinet / Carcass</option>
                  <option value="wardrobe">Wardrobe / Storage</option>
                  <option value="custom_millwork">Custom Millwork / Veneer</option>
                  <option value="retail_fixture">Retail Display Fixture</option>
                  <option value="mep_prefab">MEP Skid / Duct Prefab</option>
                  <option value="steel_precast">Steel / Precast Component</option>
                  <option value="architectural_model">Architectural Scale / Mockup</option>
                  <option value="custom_assembly">Custom Production Batch</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Quantity (Sets)</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Core / Board Spec</Label>
                <Input
                  placeholder="e.g. 18mm BWP Marine Ply"
                  value={form.materialSpec}
                  onChange={(e) => setForm({ ...form, materialSpec: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Laminate / Finish</Label>
                <Input
                  placeholder="e.g. Matte Oak + 2mm PVC Edge"
                  value={form.finishSpec}
                  onChange={(e) => setForm({ ...form, finishSpec: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Target Dispatch Date</Label>
              <Input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Shopfloor Notes</Label>
              <Textarea
                rows={2}
                placeholder="Hardware hinges, CNC grooving, or packaging instructions..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="text-xs"
              />
            </div>
            <DialogFooter>
              <Button type="submit" size="sm" disabled={createOrder.isPending} className="w-full text-xs font-bold">
                {createOrder.isPending ? "Saving..." : "Create Work Order"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
