import { getCurrencySymbol } from "@/lib/currency";
import { useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  useCreateLead,
  useCreateProject,
  useCreateTask,
  useListProjects,
  useListUsers,
  useGetCurrentUser,
  getListUsersQueryKey,
  getListLeadsQueryKey,
  getGetLeadsSummaryQueryKey,
  getListProjectsQueryKey,
  getListTasksQueryKey,
  getGetDashboardSummaryQueryKey,
} from "@workspace/api-client-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function NewLeadDialog({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const create = useCreateLead();

  const [form, setForm] = useState({
    customerName: "",
    company: "",
    contactEmail: "",
    contactPhone: "",
    projectType: "",
    location: "",
    budgetEstimate: "",
    leadSource: "",
    priority: "medium",
    stage: "lead_creation",
    status: "new",
    notes: "",
  });

  const submit = async () => {
    if (!form.customerName.trim()) {
      toast({ title: "Customer name is required", variant: "destructive" });
      return;
    }
    try {
      await create.mutateAsync({
        data: {
          customerName: form.customerName.trim(),
          company: form.company || undefined,
          contactEmail: form.contactEmail || undefined,
          contactPhone: form.contactPhone || undefined,
          projectType: form.projectType || undefined,
          location: form.location || undefined,
          budgetEstimate: form.budgetEstimate
            ? Number(form.budgetEstimate)
            : undefined,
          leadSource: form.leadSource || undefined,
          priority: form.priority as "urgent" | "high" | "medium" | "low",
          stage: form.stage as
            | "lead_creation"
            | "site_visit"
            | "drawings"
            | "boq"
            | "negotiation"
            | "finalization",
          status: form.status as
            | "new"
            | "contacted"
            | "qualified"
            | "lost"
            | "won",
          notes: form.notes || undefined,
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListLeadsQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetLeadsSummaryQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
      ]);
      toast({ title: "Lead Created", description: `Opportunity for "${form.customerName}" captured.` });
      setOpen(false);
      setForm({
        customerName: "",
        company: "",
        contactEmail: "",
        contactPhone: "",
        projectType: "",
        location: "",
        budgetEstimate: "",
        leadSource: "",
        priority: "medium",
        stage: "lead_creation",
        status: "new",
        notes: "",
      });
    } catch (err: any) {
      toast({ title: "Failed to create lead", description: err.message, variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New Lead</DialogTitle>
          <DialogDescription>
            Capture a new opportunity. A lead number will be assigned
            automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <Field label="Customer name *">
            <Input
              value={form.customerName}
              onChange={(e) =>
                setForm({ ...form, customerName: e.target.value })
              }
              placeholder="Mahesh Bhatia"
            />
          </Field>
          <Field label="Company">
            <Input
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
              placeholder="Lumina Hospitality Group"
            />
          </Field>
          <Field label="Email">
            <Input
              type="email"
              value={form.contactEmail}
              onChange={(e) =>
                setForm({ ...form, contactEmail: e.target.value })
              }
              placeholder="contact@example.com"
            />
          </Field>
          <Field label="Phone">
            <Input
              value={form.contactPhone}
              onChange={(e) =>
                setForm({ ...form, contactPhone: e.target.value })
              }
              placeholder="+91 98765 43210"
            />
          </Field>
          <Field label="Project type">
            <Input
              value={form.projectType}
              onChange={(e) =>
                setForm({ ...form, projectType: e.target.value })
              }
              placeholder="Hotel Interior Fit-out"
            />
          </Field>
          <Field label="Location">
            <Input
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              placeholder="Bandra West, Mumbai"
            />
          </Field>
          <Field label={`Budget estimate (${getCurrencySymbol()})`}>
            <Input
              type="number"
              value={form.budgetEstimate}
              onChange={(e) =>
                setForm({ ...form, budgetEstimate: e.target.value })
              }
              placeholder="32500000"
            />
          </Field>
          <Field label="Lead source">
            <Input
              value={form.leadSource}
              onChange={(e) =>
                setForm({ ...form, leadSource: e.target.value })
              }
              placeholder="Referral / Inbound / Tender"
            />
          </Field>
          <Field label="Priority">
            <Select
              value={form.priority}
              onValueChange={(v) => setForm({ ...form, priority: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Stage">
            <Select
              value={form.stage}
              onValueChange={(v) => setForm({ ...form, stage: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="lead_creation">Lead creation</SelectItem>
                <SelectItem value="site_visit">Site visit</SelectItem>
                <SelectItem value="drawings">Drawings</SelectItem>
                <SelectItem value="boq">BOQ</SelectItem>
                <SelectItem value="negotiation">Negotiation</SelectItem>
                <SelectItem value="finalization">Finalization</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Status">
            <Select
              value={form.status}
              onValueChange={(v) => setForm({ ...form, status: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="contacted">Contacted</SelectItem>
                <SelectItem value="qualified">Qualified</SelectItem>
                <SelectItem value="won">Won</SelectItem>
                <SelectItem value="lost">Lost</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Notes">
              <Textarea
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Additional context, requirements, or next steps."
                rows={3}
              />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={!form.customerName.trim() || create.isPending}
          >
            {create.isPending ? "Creating..." : "Create lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewProjectDialog({ trigger, onCreated }: { trigger: ReactNode; onCreated?: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const create = useCreateProject();
  const { data: usersList } = useListUsers();

  const [form, setForm] = useState({
    name: "",
    type: "",
    location: "",
    clientName: "",
    startDate: "",
    endDate: "",
    budget: "",
    contractValue: "",
    approvedBudget: "",
    overheadPercent: "10",
    projectManagerId: "none",
    siteEngineerId: "none",
    siteSupervisorId: "none",
    qaEngineerId: "none",
    teamSize: "",
    siteLat: "",
    siteLng: "",
    geofenceRadiusMeters: "250",
    description: "",
    status: "planning",
  });

  const submit = async () => {
    if (!form.name.trim()) {
      toast({ title: "Project name is required", variant: "destructive" });
      return;
    }
    const toId = (val: string) => (!val || val === "none" ? undefined : Number(val));
    const budgetNum = form.approvedBudget ? Number(form.approvedBudget) : (form.budget ? Number(form.budget) : undefined);
    const contractNum = form.contractValue ? Number(form.contractValue) : (form.budget ? Number(form.budget) : undefined);

    try {
      const created = await create.mutateAsync({
        data: {
          name: form.name.trim(),
          type: form.type || undefined,
          location: form.location || undefined,
          clientName: form.clientName || undefined,
          startDate: form.startDate || undefined,
          endDate: form.endDate || undefined,
          budget: budgetNum,
          contractValue: contractNum,
          approvedBudget: budgetNum,
          overheadPercent: form.overheadPercent !== "" ? Number(form.overheadPercent) : 10,
          projectManagerId: toId(form.projectManagerId),
          siteEngineerId: toId(form.siteEngineerId),
          siteSupervisorId: toId(form.siteSupervisorId),
          qaEngineerId: toId(form.qaEngineerId),
          teamSize: form.teamSize ? Number(form.teamSize) : undefined,
          siteLat: form.siteLat ? Number(form.siteLat) : undefined,
          siteLng: form.siteLng ? Number(form.siteLng) : undefined,
          geofenceRadiusMeters: form.geofenceRadiusMeters ? Number(form.geofenceRadiusMeters) : undefined,
          description: form.description || undefined,
          status: form.status as
            | "planning"
            | "in_progress"
            | "on_hold"
            | "completed",
        } as any,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListProjectsQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
      ]);
      toast({ title: "Project Created", description: `Project "${form.name}" created with assigned team.` });
      setOpen(false);
      setForm({
        name: "",
        type: "",
        location: "",
        clientName: "",
        startDate: "",
        endDate: "",
        budget: "",
        contractValue: "",
        approvedBudget: "",
        overheadPercent: "10",
        projectManagerId: "none",
        siteEngineerId: "none",
        siteSupervisorId: "none",
        qaEngineerId: "none",
        teamSize: "",
        siteLat: "",
        siteLng: "",
        geofenceRadiusMeters: "250",
        description: "",
        status: "planning",
      });
      if (onCreated && created?.id) onCreated(created.id);
    } catch (err: any) {
      toast({ title: "Failed to create project", description: err.message, variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New Project</DialogTitle>
          <DialogDescription>
            Set up a new project with commercial baselines and assigned site leadership team.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <div className="sm:col-span-2">
            <Field label="Project name *">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Sentinel Tech Park — Phase 2"
              />
            </Field>
          </div>
          <Field label="Type">
            <Input
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              placeholder="Commercial Build-out"
            />
          </Field>
          <Field label="Client name">
            <Input
              value={form.clientName}
              onChange={(e) => setForm({ ...form, clientName: e.target.value })}
              placeholder="Sentinel Realty"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Location">
              <Input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="Hinjewadi, Pune"
              />
            </Field>
          </div>

          <Field label={`Contract Value (Revenue ${getCurrencySymbol()})`}>
            <Input
              type="number"
              value={form.contractValue}
              onChange={(e) => setForm({ ...form, contractValue: e.target.value })}
              placeholder="e.g. 62000000"
            />
          </Field>
          <Field label={`Approved Cost Budget (${getCurrencySymbol()})`}>
            <Input
              type="number"
              value={form.approvedBudget}
              onChange={(e) => setForm({ ...form, approvedBudget: e.target.value })}
              placeholder="e.g. 52000000"
            />
          </Field>
          <Field label="Indirect Overhead Allocation (%)">
            <Input
              type="number"
              min={0}
              max={100}
              step="0.5"
              value={form.overheadPercent}
              onChange={(e) => setForm({ ...form, overheadPercent: e.target.value })}
              placeholder="10"
            />
          </Field>
          <Field label="Site GPS Latitude (Optional)">
            <Input
              type="number"
              step="any"
              value={form.siteLat}
              onChange={(e) => setForm({ ...form, siteLat: e.target.value })}
              placeholder="e.g. 18.5913"
            />
          </Field>
          <Field label="Site GPS Longitude (Optional)">
            <Input
              type="number"
              step="any"
              value={form.siteLng}
              onChange={(e) => setForm({ ...form, siteLng: e.target.value })}
              placeholder="e.g. 73.7389"
            />
          </Field>

          <Field label="Start date">
            <Input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </Field>
          <Field label="End date">
            <Input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </Field>

          <Field label="Team size">
            <Input
              type="number"
              value={form.teamSize}
              onChange={(e) => setForm({ ...form, teamSize: e.target.value })}
              placeholder="38"
            />
          </Field>
          <Field label="Status">
            <Select
              value={form.status}
              onValueChange={(v) => setForm({ ...form, status: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="planning">Planning</SelectItem>
                <SelectItem value="in_progress">In progress</SelectItem>
                <SelectItem value="on_hold">On hold</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          {/* Assigned Project Leadership Team */}
          <div className="sm:col-span-2 p-3 bg-muted/40 rounded-lg border space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
              Assigned Project Leadership Team
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Project Manager (PM)">
                <Select
                  value={form.projectManagerId}
                  onValueChange={(v) => setForm({ ...form, projectManagerId: v })}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Select PM" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">-- Unassigned --</SelectItem>
                    {usersList?.map((u) => (
                      <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                        {u.name} ({(u as any).designation || u.activeRole})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field label="Site Engineer">
                <Select
                  value={form.siteEngineerId}
                  onValueChange={(v) => setForm({ ...form, siteEngineerId: v })}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Select Site Engineer" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">-- Unassigned --</SelectItem>
                    {usersList?.map((u) => (
                      <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                        {u.name} ({(u as any).designation || u.activeRole})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field label="Site Supervisor">
                <Select
                  value={form.siteSupervisorId}
                  onValueChange={(v) => setForm({ ...form, siteSupervisorId: v })}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Select Supervisor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">-- Unassigned --</SelectItem>
                    {usersList?.map((u) => (
                      <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                        {u.name} ({(u as any).designation || u.activeRole})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field label="QA / QC Engineer">
                <Select
                  value={form.qaEngineerId}
                  onValueChange={(v) => setForm({ ...form, qaEngineerId: v })}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue placeholder="Select QA Engineer" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">-- Unassigned --</SelectItem>
                    {usersList?.map((u) => (
                      <SelectItem key={u.id} value={String(u.id)} className="text-xs">
                        {u.name} ({(u as any).designation || u.activeRole})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          </div>

          <div className="sm:col-span-2">
            <Field label="Description">
              <Textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Scope, deliverables, key constraints."
                rows={3}
              />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={!form.name.trim() || create.isPending}
          >
            {create.isPending ? "Creating..." : "Create project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewTaskDialog({
  trigger,
  defaultProjectId,
}: {
  trigger: ReactNode;
  defaultProjectId?: number;
}) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const create = useCreateTask();
  const { data: currentUser } = useGetCurrentUser();
  const { data: projects } = useListProjects();
  const assignedProjects = (projects ?? []).filter(
    (p: any) =>
      (currentUser?.activeRole as string) === "admin" ||
      (currentUser?.activeRole as string) === "super_admin" ||
      Boolean(p.isAssigned)
  );
  const { data: users, refetch: refetchUsers } = useListUsers({
    query: {
      queryKey: getListUsersQueryKey(),
      staleTime: 0,
      refetchOnMount: "always",
    },
  });

  const [form, setForm] = useState({
    projectId: defaultProjectId ? String(defaultProjectId) : "",
    title: "",
    description: "",
    assignedToId: "none",
    startDate: "",
    endDate: "",
    priority: "medium",
    status: "todo",
  });

  const submit = async () => {
    if (!form.projectId) {
      toast({ title: "Please select a project", variant: "destructive" });
      return;
    }
    if (!form.title.trim()) {
      toast({ title: "Task title is required", variant: "destructive" });
      return;
    }
    try {
      await create.mutateAsync({
        data: {
          projectId: Number(form.projectId),
          title: form.title.trim(),
          description: form.description || undefined,
          assignedToId:
            form.assignedToId && form.assignedToId !== "none"
              ? Number(form.assignedToId)
              : undefined,
          startDate: form.startDate || undefined,
          endDate: form.endDate || undefined,
          priority: form.priority as "high" | "medium" | "low",
          status: form.status as
            | "todo"
            | "in_progress"
            | "in_review"
            | "completed",
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListTasksQueryKey() }),
        qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() }),
      ]);
      toast({ title: "Task Created", description: `Task "${form.title}" added to project.` });
      setOpen(false);
      setForm({
        projectId: defaultProjectId ? String(defaultProjectId) : "",
        title: "",
        description: "",
        assignedToId: "none",
        startDate: "",
        endDate: "",
        priority: "medium",
        status: "todo",
      });
    } catch (err: any) {
      toast({ title: "Failed to create task", description: err.message, variant: "destructive" });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        setOpen(isOpen);
        if (isOpen) refetchUsers();
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New Task</DialogTitle>
          <DialogDescription>
            Add a task to the board. Assign an owner and set a target date.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <div className="sm:col-span-2">
            <Field label="Title *">
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Floor 4 ceiling grid installation"
              />
            </Field>
          </div>
          <Field label="Project *">
            <Select
              value={form.projectId}
              onValueChange={(v) => setForm({ ...form, projectId: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select project" />
              </SelectTrigger>
              <SelectContent>
                {assignedProjects.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Assignee">
            <Select
              value={form.assignedToId || "none"}
              onValueChange={(v) => setForm({ ...form, assignedToId: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {users?.map((u) => (
                  <SelectItem key={u.id} value={String(u.id)}>
                    {u.name} {(u as any).designation ? `(${(u as any).designation})` : (u as any).activeRole ? `[${(u as any).activeRole}]` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Start date">
            <Input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </Field>
          <Field label="End date">
            <Input
              type="date"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </Field>
          <Field label="Priority">
            <Select
              value={form.priority}
              onValueChange={(v) => setForm({ ...form, priority: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Status">
            <Select
              value={form.status}
              onValueChange={(v) => setForm({ ...form, status: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todo">To do</SelectItem>
                <SelectItem value="in_progress">In progress</SelectItem>
                <SelectItem value="in_review">In review</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description">
              <Textarea
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Details, acceptance criteria, dependencies."
                rows={3}
              />
            </Field>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={
              !form.title.trim() || !form.projectId || create.isPending
            }
          >
            {create.isPending ? "Creating..." : "Create task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
