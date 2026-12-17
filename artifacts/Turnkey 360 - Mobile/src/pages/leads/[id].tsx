import { useParams, Link, useLocation } from "wouter";
import { useState, useRef } from "react";
import { uploadFileToServer } from "@/lib/uploadFile";
import { downloadAuthenticated } from "@/lib/authFetch";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  useGetLead,
  getGetLeadQueryKey,
  useUpdateLead,
  useConvertLead,
  useCreateLeadActivity,
  useCreateSiteVisit,
  useUpdateSiteVisit,
  useCreateDrawing,
  useUpdateDrawing,
  useCreateBoq,
  useUpdateBoq,
  useGetBoq,
  getGetBoqQueryKey,
  useAddBoqItem,
  useDeleteBoqItem,
  useCreateNegotiation,
  useUpdateNegotiation,
  useListUsers,
  getListUsersQueryKey,
  getListLeadsQueryKey,
  getListProjectsQueryKey,
  getGetDashboardSummaryQueryKey,
  getGetLeadsSummaryQueryKey,
} from "@workspace/api-client-react";
import type {
  Lead,
  LeadDetail,
  LeadActivity,
  SiteVisit,
  Drawing,
  Boq,
  Negotiation,
  LeadInput,
  SiteVisitInput,
  DrawingUpdate,
  BoqDetail,
  NegotiationUpdate,
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import {
  ChevronLeft,
  Edit,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Trophy,
  ArrowRight,
  Plus,
  CheckCircle2,
  Circle,
  FileText,
  Trash2,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Pencil,
  Check,
  X,
  Building2,
  UploadCloud,
  Download,
  Eye,
} from "lucide-react";
import { formatMoney, getCurrencySymbol } from "@/lib/currency";
import { cn } from "@/lib/utils";

const INR = (v: number) => formatMoney(v);

const STAGES = [
  { key: "lead_creation", label: "Lead Creation" },
  { key: "site_visit", label: "Site Visit" },
  { key: "drawings", label: "Drawings" },
  { key: "boq", label: "BOQ" },
  { key: "negotiation", label: "Negotiation" },
  { key: "finalization", label: "Finalization" },
] as const;

type Stage = (typeof STAGES)[number]["key"];

// ─── Stage Stepper ────────────────────────────────────────────────────────────

function StageStepper({
  currentStage,
  lead,
  isWon,
  isLost,
}: {
  currentStage: Stage;
  lead: Lead;
  isWon: boolean;
  isLost: boolean;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const update = useUpdateLead({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(lead.id) });
        qc.invalidateQueries({ queryKey: getListLeadsQueryKey() });
        toast({ title: "Stage updated" });
      },
    },
  });
  const currentIdx = STAGES.findIndex((s) => s.key === currentStage);
  return (
    <div className="w-full overflow-x-auto">
      <div className="flex items-center min-w-max">
        {STAGES.map((s, i) => {
          const done = i < currentIdx;
          const active = i === currentIdx;
          const canClick = !isWon && !isLost;
          return (
            <div key={s.key} className="flex items-center">
              <button
                disabled={!canClick || update.isPending}
                onClick={() =>
                  canClick &&
                  update.mutate({
                    id: lead.id,
                    data: { customerName: lead.customerName, stage: s.key } as LeadInput,
                  })
                }
                className={cn(
                  "flex flex-col items-center gap-1 px-3 transition-opacity",
                  canClick ? "cursor-pointer hover:opacity-80" : "cursor-default",
                  !canClick && "opacity-60",
                )}
              >
                {done ? (
                  <CheckCircle2 className="w-6 h-6 text-primary" />
                ) : active ? (
                  <div className="w-6 h-6 rounded-full border-2 border-primary bg-primary flex items-center justify-center">
                    <div className="w-2 h-2 rounded-full bg-white" />
                  </div>
                ) : (
                  <Circle className="w-6 h-6 text-muted-foreground/40" />
                )}
                <span
                  className={cn(
                    "text-xs font-medium whitespace-nowrap",
                    active ? "text-primary" : done ? "text-foreground" : "text-muted-foreground/50",
                  )}
                >
                  {s.label}
                </span>
              </button>
              {i < STAGES.length - 1 && (
                <div
                  className={cn(
                    "h-0.5 w-8 mx-1 rounded",
                    i < currentIdx ? "bg-primary" : "bg-muted-foreground/20",
                  )}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Edit Lead Dialog ─────────────────────────────────────────────────────────

function EditLeadDialog({
  lead,
  open,
  onOpenChange,
}: {
  lead: Lead;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState({
    customerName: lead.customerName,
    company: lead.company ?? "",
    contactEmail: lead.contactEmail ?? "",
    contactPhone: lead.contactPhone ?? "",
    projectType: lead.projectType ?? "",
    location: lead.location ?? "",
    budgetEstimate: lead.budgetEstimate != null ? String(lead.budgetEstimate) : "",
    leadSource: lead.leadSource ?? "",
    status: lead.status as string,
    stage: lead.stage as string,
    priority: lead.priority as string,
    expectedClosureDate: lead.expectedClosureDate ?? "",
    notes: lead.notes ?? "",
  });

  const update = useUpdateLead({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(lead.id) });
        qc.invalidateQueries({ queryKey: getListLeadsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetLeadsSummaryQueryKey() });
        onOpenChange(false);
        toast({ title: "Lead updated" });
      },
      onError: () => toast({ title: "Failed to update lead", variant: "destructive" }),
    },
  });

  const f = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [k]: e.target.value }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Lead</DialogTitle>
          <DialogDescription>Update the lead information and pipeline stage.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Customer Name *</Label>
            <Input value={form.customerName} onChange={f("customerName")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Company</Label>
            <Input value={form.company} onChange={f("company")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Email</Label>
            <Input type="email" value={form.contactEmail} onChange={f("contactEmail")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Phone</Label>
            <Input value={form.contactPhone} onChange={f("contactPhone")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Project Type</Label>
            <Input value={form.projectType} onChange={f("projectType")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Location</Label>
            <Input value={form.location} onChange={f("location")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">{`Budget Estimate (${getCurrencySymbol()})`}</Label>
            <Input type="number" value={form.budgetEstimate} onChange={f("budgetEstimate")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Lead Source</Label>
            <Input value={form.leadSource} onChange={f("leadSource")} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Status</Label>
            <Select value={form.status} onValueChange={(v) => setForm((p) => ({ ...p, status: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["new", "contacted", "qualified", "lost", "won"].map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Stage</Label>
            <Select value={form.stage} onValueChange={(v) => setForm((p) => ({ ...p, stage: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {STAGES.map((s) => (
                  <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Priority</Label>
            <Select value={form.priority} onValueChange={(v) => setForm((p) => ({ ...p, priority: v }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {["urgent", "high", "medium", "low"].map((p) => (
                  <SelectItem key={p} value={p} className="capitalize">{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Expected Closure</Label>
            <Input type="date" value={form.expectedClosureDate} onChange={f("expectedClosureDate")} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">Notes</Label>
            <Textarea value={form.notes} onChange={f("notes")} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            disabled={!form.customerName.trim() || update.isPending}
            onClick={() =>
              update.mutate({
                id: lead.id,
                data: {
                  customerName: form.customerName,
                  company: form.company || undefined,
                  contactEmail: form.contactEmail || undefined,
                  contactPhone: form.contactPhone || undefined,
                  projectType: form.projectType || undefined,
                  location: form.location || undefined,
                  budgetEstimate: form.budgetEstimate ? Number(form.budgetEstimate) : undefined,
                  leadSource: form.leadSource || undefined,
                  status: form.status as LeadInput["status"],
                  stage: form.stage as LeadInput["stage"],
                  priority: form.priority as LeadInput["priority"],
                  expectedClosureDate: form.expectedClosureDate || undefined,
                  notes: form.notes || undefined,
                },
              })
            }
          >
            {update.isPending ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Activities Tab ───────────────────────────────────────────────────────────

type ActivityRow = LeadActivity & { createdByName?: string | null };

function ActivitiesTab({ leadId, activities }: { leadId: number; activities: ActivityRow[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ activityType: "note", title: "", description: "" });

  const create = useCreateLeadActivity({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        setOpen(false);
        setForm({ activityType: "note", title: "", description: "" });
        toast({ title: "Activity logged" });
      },
      onError: () => toast({ title: "Failed to log activity", variant: "destructive" }),
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)} className="gap-2">
          <Plus className="w-4 h-4" /> Add Activity
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Activity</DialogTitle>
            <DialogDescription>Record a call, meeting, email or note for this lead.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={form.activityType} onValueChange={(v) => setForm((p) => ({ ...p, activityType: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["call", "meeting", "email", "note", "other"].map((t) => (
                    <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Title *</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Discovery call with client"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
                placeholder="Notes from the activity..."
              />
            </div>
          </div>
          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={!form.title.trim() || create.isPending}
              onClick={() =>
                create.mutate({
                  leadId,
                  data: { activityType: form.activityType, title: form.title, description: form.description || undefined },
                })
              }
            >
              {create.isPending ? "Saving…" : "Log activity"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {activities.length > 0 ? (
        <div className="space-y-3">
          {activities.map((a) => (
            <div key={a.id} className="flex gap-3">
              <div className="mt-1 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4 text-primary" />
              </div>
              <div className="flex-1 p-3 rounded-lg border bg-card">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{a.title}</span>
                    <Badge variant="secondary" className="text-xs capitalize">{a.activityType}</Badge>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {format(new Date(a.createdAt), "MMM d, h:mm a")}
                  </span>
                </div>
                {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
                {"createdByName" in a && a.createdByName && (
                  <p className="text-xs text-muted-foreground/60 mt-1">by {a.createdByName as string}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 border rounded-lg border-dashed text-muted-foreground">
          No activities recorded yet. Log a call, meeting or note to get started.
        </div>
      )}
    </div>
  );
}

// ─── Site Visits Tab ──────────────────────────────────────────────────────────

type SiteVisitRow = SiteVisit & { engineerName?: string | null };

function SiteVisitsTab({ leadId, visits }: { leadId: number; visits: SiteVisitRow[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: users, refetch: refetchUsers } = useListUsers({
    query: {
      queryKey: getListUsersQueryKey(),
      staleTime: 0,
      refetchOnMount: "always",
    },
  });
  const [open, setOpen] = useState(false);
  const blank = {
    visitDate: new Date().toISOString().slice(0, 10),
    visitTime: "",
    engineerId: "",
    siteAddress: "",
    latitude: "",
    longitude: "",
    measurements: "",
    observations: "",
    status: "pending" as SiteVisitInput["status"],
  };
  const [form, setForm] = useState(blank);

  const create = useCreateSiteVisit({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        setOpen(false);
        setForm(blank);
        toast({ title: "Site visit scheduled" });
      },
    },
  });

  const markDone = useUpdateSiteVisit({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        toast({ title: "Visit marked as completed" });
      },
    },
  });

  const statusColor: Record<string, string> = {
    completed: "bg-emerald-100 text-emerald-700",
    pending: "bg-amber-100 text-amber-700",
    cancelled: "bg-red-100 text-red-700",
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)} className="gap-2">
          <Plus className="w-4 h-4" /> Schedule Visit
        </Button>
      </div>

      <Dialog open={open} onOpenChange={o => { setOpen(o); if (o) refetchUsers(); }}>
        <DialogContent className="max-w-md max-h-[90vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>Schedule Site Visit</DialogTitle>
            <DialogDescription>Plan a survey and measurement visit to the project site.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 overflow-y-auto flex-1 min-h-0 pr-1">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Visit Date *</Label>
                <Input
                  type="date"
                  value={form.visitDate}
                  onChange={(e) => setForm((p) => ({ ...p, visitDate: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Visit Time</Label>
                <Input
                  type="time"
                  value={form.visitTime}
                  onChange={(e) => setForm((p) => ({ ...p, visitTime: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Assigned Engineer</Label>
              <Select
                value={form.engineerId}
                onValueChange={(v) => setForm((p) => ({ ...p, engineerId: v }))}
              >
                <SelectTrigger><SelectValue placeholder="Select engineer" /></SelectTrigger>
                <SelectContent>
                  {users?.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.name} ({u.roles?.includes("engineer") ? "Site Engineer" : u.activeRole || "Team"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Site Address</Label>
              <Input
                value={form.siteAddress}
                onChange={(e) => setForm((p) => ({ ...p, siteAddress: e.target.value }))}
                placeholder="Full site location & access notes"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Latitude (optional)</Label>
                <Input
                  type="number"
                  step="any"
                  placeholder="e.g. 19.0596"
                  value={form.latitude}
                  onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Longitude (optional)</Label>
                <Input
                  type="number"
                  step="any"
                  placeholder="e.g. 72.8295"
                  value={form.longitude}
                  onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={form.status ?? "pending"}
                onValueChange={(v) => setForm((p) => ({ ...p, status: v as SiteVisitInput["status"] }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Measurements</Label>
              <Textarea
                value={form.measurements}
                onChange={(e) => setForm((p) => ({ ...p, measurements: e.target.value }))}
                rows={2}
                placeholder="Total carpet area, slab dimensions, ceiling heights..."
              />
            </div>

            <div className="space-y-1.5">
              <Label>Observations</Label>
              <Textarea
                value={form.observations}
                onChange={(e) => setForm((p) => ({ ...p, observations: e.target.value }))}
                rows={2}
                placeholder="Structural condition, electrical intake, access constraints..."
              />
            </div>
          </div>
          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={!form.visitDate || create.isPending}
              onClick={() =>
                create.mutate({
                  leadId,
                  data: {
                    visitDate: form.visitDate,
                    visitTime: form.visitTime || undefined,
                    engineerId: form.engineerId ? Number(form.engineerId) : undefined,
                    siteAddress: form.siteAddress || undefined,
                    latitude: form.latitude ? Number(form.latitude) : undefined,
                    longitude: form.longitude ? Number(form.longitude) : undefined,
                    measurements: form.measurements || undefined,
                    observations: form.observations || undefined,
                    status: form.status,
                  },
                })
              }
            >
              {create.isPending ? "Saving…" : "Schedule visit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {visits.length > 0 ? (
        <div className="space-y-3">
          {visits.map((v) => (
            <Card key={v.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Calendar className="w-4 h-4 text-muted-foreground" />
                      <span className="font-semibold">{format(new Date(v.visitDate), "MMM d, yyyy")}</span>
                      {v.visitTime && <span className="text-muted-foreground text-sm">at {v.visitTime}</span>}
                      <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium capitalize", statusColor[v.status] ?? "bg-muted text-muted-foreground")}>
                        {v.status}
                      </span>
                      {"engineerName" in v && v.engineerName && (
                        <Badge variant="outline" className="text-xs bg-muted/40">
                          Engineer: {v.engineerName as string}
                        </Badge>
                      )}
                      {v.latitude != null && v.longitude != null && (
                        <Badge variant="secondary" className="text-xs font-mono">
                          📍 {Number(v.latitude).toFixed(4)}, {Number(v.longitude).toFixed(4)}
                        </Badge>
                      )}
                    </div>
                    {v.siteAddress && (
                      <div className="flex items-start gap-2 text-sm text-muted-foreground">
                        <MapPin className="w-4 h-4 shrink-0 mt-0.5" />{v.siteAddress}
                      </div>
                    )}
                    {v.measurements && <p className="text-sm"><span className="font-medium">Measurements:</span> {v.measurements}</p>}
                    {v.observations && <p className="text-sm"><span className="font-medium">Observations:</span> {v.observations}</p>}
                  </div>
                  {v.status === "pending" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        markDone.mutate({
                          id: v.id,
                          data: { visitDate: v.visitDate, status: "completed" } as SiteVisitInput,
                        })
                      }
                    >
                      <CheckCircle2 className="w-4 h-4 mr-1" /> Mark Done
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 border rounded-lg border-dashed text-muted-foreground">
          No site visits scheduled yet.
        </div>
      )}
    </div>
  );
}

// ─── Drawings Tab ─────────────────────────────────────────────────────────────

type DrawingRow = Drawing & { uploadedByName?: string | null; uploadedAt?: string | null };

function DrawingsTab({ leadId, drawings }: { leadId: number; drawings: DrawingRow[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ fileName: "", fileType: "", version: "1" });
  const [fileData, setFileData] = useState<{
    name: string;
    size: number;
    type: string;
    url: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<DrawingRow | null>(null);
  const [reviewStatus, setReviewStatus] = useState<string>("approved");
  const [reviewComments, setReviewComments] = useState<string>("");

  const handleFileSelect = async (file: File) => {
    if (file.size > 50 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Maximum file size for drawings is 50MB",
        variant: "destructive",
      });
      return;
    }
    try {
      const uploaded = await uploadFileToServer(file);
      setFileData(uploaded);
      setForm((prev) => ({
        ...prev,
        fileName: file.name,
        fileType: uploaded.type,
      }));
    } catch (err: any) {
      toast({
        title: "Drawing upload failed",
        description: err?.message || "Failed to upload drawing file",
        variant: "destructive",
      });
    }
  };

  const create = useCreateDrawing({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        setOpen(false);
        setForm({ fileName: "", fileType: "", version: "1" });
        setFileData(null);
        toast({ title: "Drawing uploaded successfully" });
      },
    },
  });

  const patchDrawing = useUpdateDrawing({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        toast({ title: "Drawing updated" });
      },
    },
  });

  const statusColors: Record<string, string> = {
    draft: "bg-slate-100 text-slate-600",
    submitted: "bg-blue-100 text-blue-700",
    approved: "bg-emerald-100 text-emerald-700",
    rejected: "bg-red-100 text-red-700",
    superseded: "bg-orange-100 text-orange-700",
  };

  const nextStatus: Record<string, DrawingUpdate["status"]> = {
    draft: "submitted",
    submitted: "approved",
    rejected: "draft",
  };

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes || bytes <= 0) return "";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)} className="gap-2">
          <UploadCloud className="w-4 h-4" /> Upload Drawing
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Drawing / CAD Blueprint</DialogTitle>
            <DialogDescription>
              Upload architectural plans, structural drawings, or MEP layouts for this lead.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Drag & Drop File Picker */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-colors flex flex-col items-center justify-center gap-2",
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/30"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg,.zip,.cad,.svg"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
                }}
              />

              {fileData ? (
                <div className="flex items-center gap-3 w-full bg-primary/10 border border-primary/20 rounded-md p-3 text-left">
                  <FileText className="w-8 h-8 shrink-0 text-primary" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate text-primary">{fileData.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatFileSize(fileData.size)} • {fileData.type} Ready for upload
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFileData(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
              ) : (
                <>
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                    <UploadCloud className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">Click to browse or drop drawing file here</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Supports PDF, DWG, DXF, PNG, JPG, CAD, ZIP (up to 50MB)
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Drawing Name / Title *</Label>
              <Input
                value={form.fileName}
                onChange={(e) => setForm((p) => ({ ...p, fileName: e.target.value }))}
                placeholder="e.g. Architectural Ground Floor Plan Rev-2.pdf"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Discipline / Format</Label>
                <Input
                  value={form.fileType}
                  onChange={(e) => setForm((p) => ({ ...p, fileType: e.target.value }))}
                  placeholder="PDF, DWG, Architectural..."
                />
              </div>
              <div className="space-y-1.5">
                <Label>Revision Version</Label>
                <Input
                  type="number"
                  min={1}
                  value={form.version}
                  onChange={(e) => setForm((p) => ({ ...p, version: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setOpen(false);
                setFileData(null);
              }}
            >
              Cancel
            </Button>
            <Button
              disabled={!form.fileName.trim() || create.isPending}
              onClick={() =>
                create.mutate({
                  leadId,
                  data: {
                    fileName: form.fileName,
                    fileType: form.fileType || fileData?.type || undefined,
                    fileSize: fileData?.size || undefined,
                    fileUrl: fileData?.url || undefined,
                    version: Number(form.version) || 1,
                  },
                })
              }
            >
              {create.isPending ? "Uploading…" : "Upload Drawing"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Drawing — {reviewTarget?.fileName}</DialogTitle>
            <DialogDescription>
              Submit formal architectural or MEP coordination review feedback for version {reviewTarget?.version}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Approval Decision</Label>
              <Select value={reviewStatus} onValueChange={setReviewStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="approved">Approve Drawing</SelectItem>
                  <SelectItem value="rejected">Reject / Revisions Needed</SelectItem>
                  <SelectItem value="submitted">Mark Under Review</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Reviewer Comments / Observations</Label>
              <Textarea
                value={reviewComments}
                onChange={(e) => setReviewComments(e.target.value)}
                rows={3}
                placeholder="Compliance with bylaws, MEP corridor clearances, design remarks..."
              />
            </div>
          </div>
          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={() => setReviewOpen(false)}>Cancel</Button>
            <Button
              disabled={patchDrawing.isPending}
              onClick={() => {
                if (reviewTarget) {
                  patchDrawing.mutate({
                    id: reviewTarget.id,
                    data: {
                      status: reviewStatus as DrawingUpdate["status"],
                      reviewerComments: reviewComments || undefined,
                    },
                  });
                  setReviewOpen(false);
                }
              }}
            >
              {patchDrawing.isPending ? "Submitting…" : "Save Review"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {drawings.length > 0 ? (
        <div className="space-y-3">
          {drawings.map((d) => (
            <Card key={d.id} className="transition-all hover:shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0 mt-0.5">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {d.fileUrl ? (
                          <button
                            type="button"
                            onClick={() => void downloadAuthenticated(d.fileUrl!, { filename: d.fileName || undefined, openInTab: true })}
                            className="font-semibold text-sm text-left hover:text-primary hover:underline truncate max-w-md cursor-pointer"
                            title="Click to view or download drawing"
                          >
                            {d.fileName}
                          </button>
                        ) : (
                          <span className="font-semibold text-sm truncate max-w-md">{d.fileName}</span>
                        )}
                        <Badge variant="outline" className="text-xs">v{d.version}</Badge>
                        <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium capitalize", statusColors[d.status] ?? "bg-muted text-muted-foreground")}>
                          {d.status}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {d.fileType || "Drawing"}
                        {d.fileSize ? ` · ${formatFileSize(d.fileSize)}` : ""}
                      </p>
                      {d.reviewerComments && (
                        <p className="text-sm italic text-muted-foreground bg-muted/40 p-2 rounded-md">
                          "{d.reviewerComments}"
                        </p>
                      )}
                      {"uploadedByName" in d && d.uploadedByName && (
                        <p className="text-xs text-muted-foreground/60">
                          Uploaded by {d.uploadedByName as string}
                          {"uploadedAt" in d && d.uploadedAt
                            ? ` · ${format(new Date(d.uploadedAt as string), "MMM d, yyyy")}`
                            : ""}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {d.fileUrl && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs h-8 text-primary border-primary/20 hover:bg-primary/5"
                        onClick={() => void downloadAuthenticated(d.fileUrl!, { filename: d.fileName || undefined, openInTab: true })}
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => {
                        setReviewTarget(d);
                        setReviewStatus(d.status === "approved" ? "approved" : d.status === "rejected" ? "rejected" : "approved");
                        setReviewComments(d.reviewerComments || "");
                        setReviewOpen(true);
                      }}
                    >
                      Review
                    </Button>
                    {nextStatus[d.status] && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={() => patchDrawing.mutate({ id: d.id, data: { status: nextStatus[d.status] } })}
                      >
                        → {nextStatus[d.status]}
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 border rounded-lg border-dashed text-muted-foreground">
          <FileText className="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p className="font-medium">No drawings uploaded yet</p>
          <p className="text-xs mt-1">Upload CAD layouts, architectural drawings, or MEP plans for this lead.</p>
        </div>
      )}
    </div>
  );
}

// ─── BOQ Items Panel ──────────────────────────────────────────────────────────

function BOQItemsPanel({ boqId, leadId, onClose }: { boqId: number; leadId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: boq, isLoading } = useGetBoq(boqId);
  const [form, setForm] = useState({
    itemName: "",
    category: "",
    quantity: "",
    unit: "sqft",
    unitPrice: "",
    taxPercent: "18",
    marginPercent: "12",
  });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    itemName: "",
    category: "",
    quantity: "",
    unit: "sqft",
    unitPrice: "",
    taxPercent: "18",
    marginPercent: "12",
  });

  const updateItemMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Record<string, unknown> }) => {
      const res = await fetch(`/api/boq-items/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update item");
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: getGetBoqQueryKey(boqId) });
      qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
      setEditingId(null);
      toast({ title: "BOQ item updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update BOQ item", variant: "destructive" });
    },
  });

  const startEdit = (item: any) => {
    setEditingId(item.id);
    setEditForm({
      itemName: item.itemName ?? "",
      category: item.category ?? "",
      quantity: String(item.quantity ?? ""),
      unit: item.unit ?? "sqft",
      unitPrice: String(item.unitPrice ?? ""),
      taxPercent: String(item.taxPercent ?? "18"),
      marginPercent: String(item.marginPercent ?? "12"),
    });
  };

  const saveEdit = (id: number) => {
    updateItemMutation.mutate({
      id,
      data: {
        itemName: editForm.itemName,
        category: editForm.category || undefined,
        quantity: Number(editForm.quantity),
        unit: editForm.unit || undefined,
        unitPrice: Number(editForm.unitPrice),
        taxPercent: Number(editForm.taxPercent),
        marginPercent: Number(editForm.marginPercent),
      },
    });
  };

  const addItem = useAddBoqItem({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBoqQueryKey(boqId) });
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        setForm((p) => ({ ...p, itemName: "", category: "", quantity: "", unitPrice: "" }));
        toast({ title: "Item added to BOQ" });
      },
    },
  });

  const deleteItem = useDeleteBoqItem({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetBoqQueryKey(boqId) });
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        toast({ title: "Item removed from BOQ" });
      },
    },
  });

  if (isLoading) return <div className="py-8 text-center text-muted-foreground">Loading BOQ…</div>;
  if (!boq) return null;

  const typed = boq as BoqDetail;
  const items = typed.items ?? [];

  const categoryTotals = items.reduce((acc, it) => {
    const cat = it.category || "General";
    acc[cat] = (acc[cat] || 0) + (Number(it.totalPrice) || 0);
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="border-t p-4 space-y-4 bg-muted/30">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-semibold text-sm">Line Items — BOQ v{typed.version}</h4>
          <p className="text-xs text-muted-foreground">Detailed rate analysis, margins, and taxes</p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}><ChevronUp className="w-4 h-4" /></Button>
      </div>

      {items.length > 0 && Object.keys(categoryTotals).length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1 pb-1">
          {Object.entries(categoryTotals).map(([cat, total]) => (
            <div key={cat} className="px-2.5 py-1 rounded-md bg-card border text-[11px] flex items-center gap-1.5 shadow-2xs">
              <span className="text-muted-foreground font-medium">{cat}:</span>
              <span className="font-bold text-foreground">{INR(total)}</span>
            </div>
          ))}
        </div>
      )}

      {items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-muted-foreground border-b">
              <tr>
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 pr-3">Category</th>
                <th className="py-2 pr-3 text-right">Qty</th>
                <th className="py-2 pr-3">Unit</th>
                <th className="py-2 pr-3 text-right">Unit Price</th>
                <th className="py-2 pr-3 text-right">Tax%</th>
                <th className="py-2 pr-3 text-right">Margin%</th>
                <th className="py-2 text-right">Total</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((it) => {
                const isEditing = editingId === it.id;
                if (isEditing) {
                  const q = Number(editForm.quantity) || 0;
                  const up = Number(editForm.unitPrice) || 0;
                  const tax = Number(editForm.taxPercent) || 0;
                  const margin = Number(editForm.marginPercent) || 0;
                  const liveBase = q * up;
                  const liveTotal = liveBase + (liveBase * tax) / 100 + (liveBase * margin) / 100;

                  return (
                    <tr key={it.id} className="bg-primary/5">
                      <td className="py-2 pr-2">
                        <Input
                          value={editForm.itemName}
                          onChange={(e) => setEditForm((p) => ({ ...p, itemName: e.target.value }))}
                          className="h-7 text-xs"
                          placeholder="Item Name"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <Input
                          value={editForm.category}
                          onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                          className="h-7 text-xs w-24"
                          placeholder="Category"
                        />
                      </td>
                      <td className="py-2 pr-2 text-right">
                        <Input
                          type="number"
                          value={editForm.quantity}
                          onChange={(e) => setEditForm((p) => ({ ...p, quantity: e.target.value }))}
                          className="h-7 text-xs w-20 text-right"
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <Input
                          value={editForm.unit}
                          onChange={(e) => setEditForm((p) => ({ ...p, unit: e.target.value }))}
                          className="h-7 text-xs w-16"
                        />
                      </td>
                      <td className="py-2 pr-2 text-right">
                        <Input
                          type="number"
                          value={editForm.unitPrice}
                          onChange={(e) => setEditForm((p) => ({ ...p, unitPrice: e.target.value }))}
                          className="h-7 text-xs w-24 text-right"
                        />
                      </td>
                      <td className="py-2 pr-2 text-right">
                        <Input
                          type="number"
                          value={editForm.taxPercent}
                          onChange={(e) => setEditForm((p) => ({ ...p, taxPercent: e.target.value }))}
                          className="h-7 text-xs w-16 text-right"
                        />
                      </td>
                      <td className="py-2 pr-2 text-right">
                        <Input
                          type="number"
                          value={editForm.marginPercent}
                          onChange={(e) => setEditForm((p) => ({ ...p, marginPercent: e.target.value }))}
                          className="h-7 text-xs w-16 text-right"
                        />
                      </td>
                      <td className="py-2 text-right font-semibold text-primary">
                        {INR(liveTotal)}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                            disabled={updateItemMutation.isPending || !editForm.itemName}
                            onClick={() => saveEdit(it.id)}
                            title="Save Changes"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => setEditingId(null)}
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={it.id} className="hover:bg-muted/50">
                    <td className="py-2 pr-3 font-medium">{it.itemName}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{it.category ?? "—"}</td>
                    <td className="py-2 pr-3 text-right">{it.quantity}</td>
                    <td className="py-2 pr-3">{it.unit ?? "—"}</td>
                    <td className="py-2 pr-3 text-right">{INR(it.unitPrice)}</td>
                    <td className="py-2 pr-3 text-right">{it.taxPercent}%</td>
                    <td className="py-2 pr-3 text-right">{it.marginPercent}%</td>
                    <td className="py-2 text-right font-semibold">{INR(it.totalPrice)}</td>
                    <td className="py-2 pl-2 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => startEdit(it)}
                          className="text-muted-foreground hover:text-primary p-1 rounded hover:bg-muted"
                          title="Edit Item"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteItem.mutate({ id: it.id })}
                          className="text-destructive hover:text-destructive/80 p-1 rounded hover:bg-destructive/10"
                          title="Delete Item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground text-center py-2">No items yet. Add a line item below.</p>
      )}

      <div className="border-t pt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Add Line Item</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Input
            placeholder="Item name *"
            value={form.itemName}
            onChange={(e) => setForm((p) => ({ ...p, itemName: e.target.value }))}
            className="sm:col-span-2 text-sm"
          />
          <Input
            placeholder="Category"
            value={form.category}
            onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
            className="text-sm"
          />
          <Input
            placeholder="Unit"
            value={form.unit}
            onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))}
            className="text-sm"
          />
          <Input
            placeholder="Quantity"
            type="number"
            value={form.quantity}
            onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))}
            className="text-sm"
          />
          <Input
            placeholder={`Unit Price (${getCurrencySymbol()})`}
            type="number"
            value={form.unitPrice}
            onChange={(e) => setForm((p) => ({ ...p, unitPrice: e.target.value }))}
            className="text-sm"
          />
          <Input
            placeholder="Tax %"
            type="number"
            value={form.taxPercent}
            onChange={(e) => setForm((p) => ({ ...p, taxPercent: e.target.value }))}
            className="text-sm"
          />
          <Input
            placeholder="Margin %"
            type="number"
            value={form.marginPercent}
            onChange={(e) => setForm((p) => ({ ...p, marginPercent: e.target.value }))}
            className="text-sm"
          />
        </div>
        <Button
          size="sm"
          className="mt-2"
          disabled={!form.itemName.trim() || !form.quantity || !form.unitPrice || addItem.isPending}
          onClick={() =>
            addItem.mutate({
              boqId,
              data: {
                itemName: form.itemName,
                category: form.category || undefined,
                quantity: Number(form.quantity),
                unit: form.unit || undefined,
                unitPrice: Number(form.unitPrice),
                taxPercent: Number(form.taxPercent),
                marginPercent: Number(form.marginPercent),
              },
            })
          }
        >
          {addItem.isPending ? "Adding…" : "Add item"}
        </Button>
      </div>

      <div className="border-t pt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        {([
          { label: "Subtotal", val: typed.subtotal },
          { label: "Tax", val: typed.taxTotal },
          { label: "Margin", val: typed.marginTotal },
          { label: "Grand Total", val: typed.grandTotal },
        ] as const).map(({ label, val }) => (
          <div key={label} className="space-y-0.5">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="font-bold">{INR(Number(val ?? 0))}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── BOQ Tab ──────────────────────────────────────────────────────────────────

type BoqRow = Boq;

function BOQTab({ leadId, boqs }: { leadId: number; boqs: BoqRow[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [expandedId, setExpandedId] = useState<number | null>(boqs[0]?.id ?? null);

  const createBoqMutation = useCreateBoq({
    mutation: {
      onSuccess: (newBoq) => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        setExpandedId(newBoq.id);
        toast({ title: `BOQ v${newBoq.version} created` });
      },
    },
  });

  const updateBoqMutation = useUpdateBoq({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        toast({ title: "BOQ status updated" });
      },
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          size="sm"
          className="gap-2"
          onClick={() => createBoqMutation.mutate({ leadId, data: {} })}
          disabled={createBoqMutation.isPending}
        >
          <Plus className="w-4 h-4" />
          {createBoqMutation.isPending ? "Creating…" : "New BOQ Version"}
        </Button>
      </div>

      {boqs.length > 0 ? (
        <div className="space-y-3">
          {boqs.map((b) => (
            <div key={b.id} className="border rounded-lg overflow-hidden">
              <div
                className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-muted/50"
                onClick={() => setExpandedId(expandedId === b.id ? null : b.id)}
              >
                <div className="flex items-center gap-3">
                  {expandedId === b.id ? (
                    <ChevronUp className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  )}
                  <span className="font-semibold">BOQ v{b.version}</span>
                  <Badge variant={b.status === "approved" ? "default" : "secondary"} className="capitalize">
                    {b.status}
                  </Badge>
                </div>
                <div className="flex items-center gap-3">
                  {b.grandTotal != null && (
                    <span className="font-bold text-primary">{INR(Number(b.grandTotal))}</span>
                  )}
                  <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                    {b.status === "draft" && (
                      <Button size="sm" variant="outline" onClick={() => updateBoqMutation.mutate({ id: b.id, data: { status: "submitted" } })}>
                        Submit
                      </Button>
                    )}
                    {b.status === "submitted" && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => updateBoqMutation.mutate({ id: b.id, data: { status: "approved" } })}>
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" className="text-destructive" onClick={() => updateBoqMutation.mutate({ id: b.id, data: { status: "rejected" } })}>
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              {expandedId === b.id && <BOQItemsPanel boqId={b.id} leadId={leadId} onClose={() => setExpandedId(null)} />}
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 border rounded-lg border-dashed text-muted-foreground">
          No BOQs yet. Create the first version to start adding line items.
        </div>
      )}
    </div>
  );
}

// ─── Negotiations Tab ─────────────────────────────────────────────────────────

type NegotiationRow = Negotiation;

function NegotiationsTab({ leadId, negotiations }: { leadId: number; negotiations: NegotiationRow[] }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ revisedAmount: "", discountPercent: "", notes: "" });

  const create = useCreateNegotiation({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        setOpen(false);
        setForm({ revisedAmount: "", discountPercent: "", notes: "" });
        toast({ title: "Negotiation round added" });
      },
    },
  });

  const patchNeg = useUpdateNegotiation({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        toast({ title: "Negotiation updated" });
      },
    },
  });

  const statusColors: Record<string, string> = {
    pending: "bg-amber-100 text-amber-700",
    approved: "bg-emerald-100 text-emerald-700",
    rejected: "bg-red-100 text-red-700",
  };

  const latestApprovedRound = negotiations
    .filter((n) => n.status === "approved")
    .slice(-1)[0];

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen(true)} className="gap-2">
          <Plus className="w-4 h-4" /> New Round
        </Button>
      </div>

      {latestApprovedRound && (
        <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold text-sm">
                Commercials Finalized at {INR(Number(latestApprovedRound.revisedAmount))}
              </span>
              <Badge className="bg-emerald-600 text-white text-[10px]">Round {latestApprovedRound.roundNumber}</Badge>
            </div>
            <p className="text-xs text-emerald-700">
              Discount terms approved. You are ready to close this deal and convert the lead into an active project.
            </p>
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Negotiation Round</DialogTitle>
            <DialogDescription>
              Record a revised offer. Discount &gt;10% will require admin approval.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Revised Amount ({getCurrencySymbol()})</Label>
                <Input
                  type="number"
                  value={form.revisedAmount}
                  onChange={(e) => setForm((p) => ({ ...p, revisedAmount: e.target.value }))}
                  placeholder="e.g. 28500000"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Discount %</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={form.discountPercent}
                  onChange={(e) => setForm((p) => ({ ...p, discountPercent: e.target.value }))}
                  placeholder="e.g. 5.5"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                rows={3}
                placeholder="Terms agreed, client feedback..."
              />
            </div>
            {Number(form.discountPercent || 0) > 10 && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                Discount exceeds 10% — this round will require admin approval.
              </div>
            )}
          </div>
          <DialogFooter className="shrink-0">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              disabled={create.isPending}
              onClick={() =>
                create.mutate({
                  leadId,
                  data: {
                    revisedAmount: form.revisedAmount ? Number(form.revisedAmount) : undefined,
                    discountPercent: form.discountPercent ? Number(form.discountPercent) : undefined,
                    notes: form.notes || undefined,
                  },
                })
              }
            >
              {create.isPending ? "Saving…" : "Add round"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {negotiations.length > 0 ? (
        <div className="space-y-3">
          {negotiations.map((n) => (
            <Card key={n.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold">Round {n.roundNumber}</span>
                      <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium capitalize", statusColors[n.status] ?? "bg-muted text-muted-foreground")}>
                        {n.status}
                      </span>
                      {n.requiresApproval && (
                        <Badge variant="outline" className="text-xs text-amber-600 border-amber-300 bg-amber-50">
                          Discount &gt;10% — Policy Approval Required
                        </Badge>
                      )}
                    </div>
                    <div className="flex gap-6 text-sm">
                      {n.revisedAmount != null && (
                        <div>
                          <p className="text-xs text-muted-foreground">Revised Amount</p>
                          <p className="font-semibold text-primary">{INR(Number(n.revisedAmount))}</p>
                        </div>
                      )}
                      {n.discountPercent != null && (
                        <div>
                          <p className="text-xs text-muted-foreground">Discount</p>
                          <p className="font-semibold">{Number(n.discountPercent).toFixed(2)}%</p>
                        </div>
                      )}
                    </div>
                    {n.notes && <p className="text-sm text-muted-foreground">{n.notes}</p>}
                  </div>
                  {n.status === "pending" && (
                    <div className="flex gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => patchNeg.mutate({ id: n.id, data: { status: "approved" as NegotiationUpdate["status"] } })}
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-destructive hover:text-destructive"
                        onClick={() => patchNeg.mutate({ id: n.id, data: { status: "rejected" as NegotiationUpdate["status"] } })}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 border rounded-lg border-dashed text-muted-foreground">
          No negotiation rounds yet. Add the first round when you receive a counter-offer.
        </div>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function LeadDetail() {
  const { id } = useParams();
  const leadId = parseInt(id || "0", 10);
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: usersList } = useListUsers();
  const [convertOpen, setConvertOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [contractValue, setContractValue] = useState<number | string>("");
  const [approvedBudget, setApprovedBudget] = useState<number | string>("");
  const [selectedPmId, setSelectedPmId] = useState<string>("");
  const [selectedEngId, setSelectedEngId] = useState<string>("");
  const [selectedSupId, setSelectedSupId] = useState<string>("");
  const [selectedQaId, setSelectedQaId] = useState<string>("");

  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("tab");
      if (param && ["activities", "site_visits", "drawings", "boqs", "negotiations"].includes(param)) {
        return param;
      }
    }
    return "activities";
  });

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.replaceState({}, "", url.toString());
    }
  };

  const { data: lead, isLoading } = useGetLead(leadId, {
    query: { enabled: !!leadId, queryKey: getGetLeadQueryKey(leadId) },
  });

  const advanceMutation = useUpdateLead({
    mutation: {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        qc.invalidateQueries({ queryKey: getListLeadsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetLeadsSummaryQueryKey() });
        toast({ title: "Stage advanced successfully" });
      },
      onError: () => toast({ title: "Failed to advance stage", variant: "destructive" }),
    },
  });

  const convertMutation = useConvertLead({
    mutation: {
      onSuccess: (project) => {
        qc.invalidateQueries({ queryKey: getGetLeadQueryKey(leadId) });
        qc.invalidateQueries({ queryKey: getListLeadsQueryKey() });
        qc.invalidateQueries({ queryKey: getListProjectsQueryKey() });
        qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        qc.invalidateQueries({ queryKey: getGetLeadsSummaryQueryKey() });
        setConvertOpen(false);
        toast({
          title: "Lead converted",
          description: `Project "${(project as unknown as { name: string }).name}" created with a full lifecycle of tasks.`,
        });
        navigate(`/projects/${(project as unknown as { id: number }).id}`);
      },
      onError: (err: unknown) => {
        const e = err as { data?: { error?: string }; message?: string };
        toast({
          title: "Could not convert lead",
          description: e?.data?.error ?? e?.message ?? "Unknown error",
          variant: "destructive",
        });
      },
    },
  });

  if (isLoading) return <div className="p-6 text-muted-foreground">Loading lead details…</div>;
  if (!lead) return <div className="p-6 text-destructive">Lead not found.</div>;

  const typedLead = lead as LeadDetail & {
    activities?: ActivityRow[];
    siteVisits?: SiteVisitRow[];
    drawings?: DrawingRow[];
  };

  const isWon = typedLead.status === "won";
  const isLost = typedLead.status === "lost";
  const currentIdx = STAGES.findIndex((s) => s.key === typedLead.stage);

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/leads"><ChevronLeft className="h-5 w-5" /></Link>
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight truncate">{typedLead.customerName}</h1>
            <Badge variant="outline" className="font-mono shrink-0">{typedLead.leadNumber}</Badge>
            <Badge variant={isWon ? "default" : isLost ? "destructive" : "secondary"} className="capitalize shrink-0">{typedLead.status}</Badge>
            <Badge variant="outline" className="capitalize shrink-0 text-xs">{typedLead.priority} priority</Badge>
          </div>
          {typedLead.company && <p className="text-muted-foreground text-sm mt-0.5">{typedLead.company}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {typedLead.wonProjectId ? (
            <Button asChild className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm">
              <Link href={`/projects/${typedLead.wonProjectId}`}>
                View Project <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : !isLost ? (
            <>
              {currentIdx < STAGES.length - 1 && !isWon && (
                <Button
                  variant="outline"
                  className="gap-2 text-primary border-primary/30 hover:bg-primary/10"
                  disabled={advanceMutation.isPending}
                  onClick={() => {
                    const nextStage = STAGES[currentIdx + 1]?.key;
                    if (nextStage) {
                      advanceMutation.mutate({
                        id: typedLead.id,
                        data: {
                          customerName: typedLead.customerName,
                          stage: nextStage as LeadInput["stage"],
                          status: nextStage === "finalization" ? "won" : typedLead.status,
                        },
                      });
                    }
                  }}
                >
                  Advance to {STAGES[currentIdx + 1]?.label} <ArrowRight className="h-4 w-4" />
                </Button>
              )}
              <Button
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                onClick={() => {
                  setProjectName(`${typedLead.customerName}${typedLead.projectType ? ` — ${typedLead.projectType}` : ""}`);
                  const latestApproved = typedLead.negotiations?.find((n) => n.status === "approved") || typedLead.negotiations?.[0];
                  const latestBoqItem = typedLead.boqs?.[0];
                  const val = latestApproved?.revisedAmount
                    ? Number(latestApproved.revisedAmount)
                    : latestBoqItem?.grandTotal
                    ? Number(latestBoqItem.grandTotal)
                    : Number(typedLead.budgetEstimate || 0);
                  const bud = latestBoqItem?.grandTotal ? Number(latestBoqItem.grandTotal) : val;
                  setContractValue(val || "");
                  setApprovedBudget(bud || "");

                  const pm = usersList?.find((u: any) => u.roles?.includes("project_manager") || u.activeRole === "project_manager");
                  const eng = usersList?.find((u: any) => u.roles?.includes("engineer") || u.activeRole === "engineer");
                  const sup = usersList?.find((u: any) => u.roles?.includes("supervisor") || u.activeRole === "supervisor");
                  const qa =
                    usersList?.find((u: any) => u.roles?.includes("qa_engineer") || u.activeRole === "qa_engineer") ||
                    usersList?.find((u: any) => u.designation?.toLowerCase().includes("qa")) ||
                    eng;

                  setSelectedPmId(pm ? String(pm.id) : "");
                  setSelectedEngId(eng ? String(eng.id) : "");
                  setSelectedSupId(sup ? String(sup.id) : "");
                  setSelectedQaId(qa ? String(qa.id) : "");

                  setConvertOpen(true);
                }}
              >
                <Building2 className="h-4 w-4" /> Convert to Project
              </Button>
            </>
          ) : null}
          <Button variant="outline" className="gap-2" onClick={() => setEditOpen(true)}>
            <Edit className="h-4 w-4" /> Edit
          </Button>
        </div>
      </div>

      {/* ── Stage Stepper ── */}
      <Card>
        <CardContent className="pt-4 pb-4">
          <StageStepper
            currentStage={typedLead.stage as Stage}
            lead={typedLead}
            isWon={isWon}
            isLost={isLost}
          />
        </CardContent>
      </Card>

      {/* ── Edit Dialog ── */}
      {editOpen && (
        <EditLeadDialog lead={typedLead} open={editOpen} onOpenChange={setEditOpen} />
      )}

      {/* ── Convert Dialog ── */}
      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Convert Lead to Active Project</DialogTitle>
            <DialogDescription>
              We'll mark this lead as <b>won</b>, create the project with dual commercial baselines,
              assign the site leadership team, copy the client stakeholder, and lay down an 11-step lifecycle.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2 col-span-2">
                <Label>Project Name</Label>
                <Input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="e.g. Citygate Residences" />
              </div>
              <div className="space-y-2">
                <Label>Planned Start Date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Client Name</Label>
                <Input value={typedLead.company || typedLead.customerName} disabled className="bg-muted/50" />
              </div>
            </div>

            {/* Commercial Baselines */}
            <div className="p-3.5 rounded-lg border bg-muted/20 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Commercial Baselines</span>
                {Number(contractValue) > 0 && Number(approvedBudget) > 0 && (
                  <Badge variant="outline" className="text-emerald-700 bg-emerald-50 border-emerald-200">
                    Projected Margin: {(((Number(contractValue) - Number(approvedBudget)) / Number(contractValue)) * 100).toFixed(1)}%
                  </Badge>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Project Value / Contract Revenue ({getCurrencySymbol()})</Label>
                  <Input
                    type="number"
                    value={contractValue}
                    onChange={(e) => setContractValue(e.target.value)}
                    placeholder="Final negotiated sum"
                  />
                  <span className="text-[10px] text-muted-foreground">Sourced from approved final negotiation</span>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Approved Cost Budget ({getCurrencySymbol()})</Label>
                  <Input
                    type="number"
                    value={approvedBudget}
                    onChange={(e) => setApprovedBudget(e.target.value)}
                    placeholder="Approved BOQ cost total"
                  />
                  <span className="text-[10px] text-muted-foreground">Sourced from latest BOQ items</span>
                </div>
              </div>
            </div>

            {/* Execution Team Assignments */}
            <div className="p-3.5 rounded-lg border bg-muted/20 space-y-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Project Team Governance</span>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Project Manager (PM)</Label>
                  <Select value={selectedPmId} onValueChange={setSelectedPmId}>
                    <SelectTrigger className="text-xs">
                      <SelectValue placeholder="Select PM" />
                    </SelectTrigger>
                    <SelectContent>
                      {usersList?.map((u) => (
                        <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                          {u.name} ({((u as any).designation || u.activeRole)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Site Engineer</Label>
                  <Select value={selectedEngId} onValueChange={setSelectedEngId}>
                    <SelectTrigger className="text-xs">
                      <SelectValue placeholder="Select Site Engineer" />
                    </SelectTrigger>
                    <SelectContent>
                      {usersList?.map((u) => (
                        <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                          {u.name} ({((u as any).designation || u.activeRole)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Site Supervisor / Foreman</Label>
                  <Select value={selectedSupId} onValueChange={setSelectedSupId}>
                    <SelectTrigger className="text-xs">
                      <SelectValue placeholder="Select Supervisor" />
                    </SelectTrigger>
                    <SelectContent>
                      {usersList?.map((u) => (
                        <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                          {u.name} ({((u as any).designation || u.activeRole)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">QA / QC Engineer</Label>
                  <Select value={selectedQaId} onValueChange={setSelectedQaId}>
                    <SelectTrigger className="text-xs">
                      <SelectValue placeholder="Select QA Engineer" />
                    </SelectTrigger>
                    <SelectContent>
                      {usersList?.map((u) => (
                        <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                          {u.name} ({((u as any).designation || u.activeRole)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertOpen(false)} disabled={convertMutation.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                convertMutation.mutate({
                  id: leadId,
                  data: {
                    projectName: projectName || null,
                    startDate: startDate || null,
                    contractValue: Number(contractValue) || null,
                    approvedBudget: Number(approvedBudget) || null,
                    projectManagerId: selectedPmId ? Number(selectedPmId) : null,
                    siteEngineerId: selectedEngId ? Number(selectedEngId) : null,
                    siteSupervisorId: selectedSupId ? Number(selectedSupId) : null,
                    qaEngineerId: selectedQaId ? Number(selectedQaId) : null,
                  } as unknown as Record<string, unknown>,
                })
              }
              disabled={convertMutation.isPending || !projectName.trim()}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {convertMutation.isPending ? "Converting…" : "Convert & Initialize Project"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Body ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left sidebar */}
        <div className="md:col-span-1 space-y-4">
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Contact Info</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {typedLead.company && (
                <div><p className="text-xs text-muted-foreground">Company</p><p className="font-medium">{typedLead.company}</p></div>
              )}
              {typedLead.contactEmail && (
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  <a href={`mailto:${typedLead.contactEmail}`} className="hover:underline">{typedLead.contactEmail}</a>
                </div>
              )}
              {typedLead.contactPhone && (
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  <a href={`tel:${typedLead.contactPhone}`} className="hover:underline">{typedLead.contactPhone}</a>
                </div>
              )}
              {typedLead.location && (
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                  <span>{typedLead.location}</span>
                </div>
              )}
              {!typedLead.contactEmail && !typedLead.contactPhone && !typedLead.location && !typedLead.company && (
                <p className="text-muted-foreground text-xs">No contact info recorded.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Project Details</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {[
                { label: "Type", value: typedLead.projectType || "Unspecified" },
                { label: "Budget Estimate", value: typedLead.budgetEstimate ? INR(Number(typedLead.budgetEstimate)) : "—", primary: true },
                { label: "Lead Source", value: typedLead.leadSource || "—" },
                { label: "Created On", value: format(new Date(typedLead.createdAt), "MMM d, yyyy") },
                { label: "Expected Closure", value: typedLead.expectedClosureDate ? format(new Date(typedLead.expectedClosureDate), "MMM d, yyyy") : "—" },
                { label: "Owner", value: typedLead.ownerName ?? "—" },
              ].map(({ label, value, primary }) => (
                <div key={label} className="flex justify-between gap-2">
                  <span className="text-muted-foreground">{label}</span>
                  <span className={cn("font-medium text-right", primary && "text-primary")}>{value}</span>
                </div>
              ))}
              {typedLead.notes && (
                <div className="pt-2 border-t">
                  <p className="text-xs text-muted-foreground mb-1">Notes</p>
                  <p className="text-sm">{typedLead.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <div className="md:col-span-2">
          <Tabs value={activeTab} onValueChange={handleTabChange}>
            <TabsList className="w-full justify-start h-auto p-1.5 bg-muted/70 border border-border/80 rounded-xl shadow-2xs gap-1.5 flex-wrap">
              {[
                { value: "activities", label: "Activities", count: typedLead.activities?.length, icon: CheckCircle2 },
                { value: "site_visits", label: "Site Visits", count: typedLead.siteVisits?.length, icon: Calendar },
                { value: "drawings", label: "Drawings", count: typedLead.drawings?.length, icon: Pencil },
                { value: "boqs", label: "BOQs", count: typedLead.boqs?.length, icon: FileText },
                { value: "negotiations", label: "Negotiations", count: typedLead.negotiations?.length, icon: Trophy },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className="flex items-center gap-2 px-3.5 py-2 text-sm font-medium transition-all"
                  >
                    <Icon className="h-4 w-4 shrink-0 transition-colors" />
                    <span>{t.label}</span>
                    {t.count !== undefined && t.count > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-muted-foreground/15 text-foreground/80 font-mono font-semibold">
                        {t.count}
                      </span>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>

            <div className="py-4">
              <TabsContent value="activities" className="m-0">
                <ActivitiesTab leadId={leadId} activities={typedLead.activities ?? []} />
              </TabsContent>
              <TabsContent value="site_visits" className="m-0">
                <SiteVisitsTab leadId={leadId} visits={typedLead.siteVisits ?? []} />
              </TabsContent>
              <TabsContent value="drawings" className="m-0">
                <DrawingsTab leadId={leadId} drawings={typedLead.drawings ?? []} />
              </TabsContent>
              <TabsContent value="boqs" className="m-0">
                <BOQTab leadId={leadId} boqs={typedLead.boqs ?? []} />
              </TabsContent>
              <TabsContent value="negotiations" className="m-0">
                <NegotiationsTab leadId={leadId} negotiations={typedLead.negotiations ?? []} />
              </TabsContent>
            </div>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
