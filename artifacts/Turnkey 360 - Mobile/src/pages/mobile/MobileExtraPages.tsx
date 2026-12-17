import { useState, useMemo } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  useGetCurrentUser,
  useListLeads,
  useListMeetings,
  useListAuditLogs,
  useListTaskTemplates,
} from "@workspace/api-client-react";
import { NewLeadDialog } from "@/components/dialogs/create-dialogs";
import { NewMeetingDialog } from "@/components/dialogs/communication-dialogs";
import { canViewSalesCommercials } from "@/lib/role-navigation";
import { parseJsonResponseSafely } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/currency";
import { format } from "date-fns";
import {
  Users,
  Calendar,
  Building2,
  Shield,
  Layers,
  Search,
  MapPin,
  ArrowUpRight,
  Plus,
} from "lucide-react";

const INR = { format: (v: number) => formatMoney(v) };

export function MobileLeadsPage() {
  const { data: user } = useGetCurrentUser();
  const canSeeMoney = canViewSalesCommercials(user?.activeRole);
  const { data: rawLeads, isLoading } = useListLeads();
  const leads = Array.isArray(rawLeads) ? rawLeads : [];
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(20);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (l: any) =>
        (l.customerName || "").toLowerCase().includes(q) ||
        (l.company || "").toLowerCase().includes(q) ||
        (l.location || "").toLowerCase().includes(q),
    );
  }, [leads, search]);

  const canCreateLead = ["super_admin", "admin", "sales_manager", "project_manager"].includes(
    String(user?.activeRole || "")
  );

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">Sales Leads</h1>
          <p className="text-xs text-muted-foreground">{filtered.length} client enquiries</p>
        </div>
        {canCreateLead && (
          <NewLeadDialog
            trigger={
              <Button size="sm" className="h-9 rounded-xl px-3 text-xs font-semibold gap-1">
                <Plus className="w-4 h-4" /> Lead
              </Button>
            }
          />
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
        <Input
          placeholder="Search client, company, or location..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10 rounded-xl text-sm bg-muted/40"
        />
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading leads...</div>
      ) : filtered.length === 0 ? (
        <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
          <Users className="w-7 h-7 mx-auto mb-1.5 opacity-50" />
          No matching leads found.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.slice(0, limit).map((lead: any) => (
            <Link key={lead.id} href={`/leads/${lead.id}`}>
              <Card className="rounded-xl border-border/80 hover:border-primary/40 active:scale-[0.99] transition-all cursor-pointer mb-2">
                <CardContent className="p-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{lead.customerName}</p>
                      {lead.company && (
                        <p className="text-[11px] text-muted-foreground truncate">{lead.company}</p>
                      )}
                    </div>
                    <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                      {String(lead.status || "new").replace(/_/g, " ")}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {lead.location || "Location TBD"}
                    </span>
                    <span className="font-mono font-bold text-foreground shrink-0 flex items-center gap-1">
                      {canSeeMoney ? INR.format(Number(lead.budgetEstimate || 0)) : "View"}
                      <ArrowUpRight className="w-3 h-3 text-primary" />
                    </span>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
          {filtered.length > limit && (
            <Button variant="outline" className="w-full rounded-xl text-xs" onClick={() => setLimit((n) => n + 20)}>
              Show More ({filtered.length - limit} remaining)
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function MobileMeetingsPage() {
  const { data: rawMeetings, isLoading } = useListMeetings();
  const meetings = Array.isArray(rawMeetings) ? rawMeetings : [];
  const [search, setSearch] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m: any) =>
        (m.title || "").toLowerCase().includes(q) ||
        (m.projectName || "").toLowerCase().includes(q) ||
        (m.location || "").toLowerCase().includes(q),
    );
  }, [meetings, search]);

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">Meetings &amp; MOM</h1>
          <p className="text-xs text-muted-foreground">{filtered.length} scheduled or logged meetings</p>
        </div>
        <NewMeetingDialog
          trigger={
            <Button size="sm" className="h-9 rounded-xl px-3 text-xs font-semibold gap-1">
              <Plus className="w-4 h-4" /> Schedule
            </Button>
          }
        />
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
        <Input
          placeholder="Search meetings or project..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10 rounded-xl text-sm bg-muted/40"
        />
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading meetings...</div>
      ) : filtered.length === 0 ? (
        <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
          <Calendar className="w-7 h-7 mx-auto mb-1.5 opacity-50" />
          No meetings logged yet.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.slice(0, 25).map((m: any) => (
            <Card key={m.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground">{m.title}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {m.projectName || "Workspace Meeting"} · {m.location || "On-site / Call"}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                    {String(m.status || "scheduled").replace(/_/g, " ")}
                  </Badge>
                </div>
                {m.meetingDate && (
                  <p className="text-[11px] font-mono text-primary">
                    {format(new Date(m.meetingDate), "dd MMM yyyy, h:mm a")}
                  </p>
                )}
                {m.agenda && <p className="text-xs text-muted-foreground line-clamp-2">{m.agenda}</p>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function MobileBranchesPage() {
  const { taxConfig, terminology } = useTenantConfig();
  const taxIdLabel = taxConfig.taxIdLabel || "Tax ID";
  const siteLabel = terminology.siteLabel || "Site";
  const { data: branches = [], isLoading, isError, refetch } = useQuery<any[]>({
    queryKey: ["enterprise_branches"],
    queryFn: async () => {
      const res = await fetch("/api/enterprise/branches", { credentials: "include" });
      const data = await parseJsonResponseSafely<any>(res);
      if (Array.isArray(data)) return data;
      if (Array.isArray(data?.data)) return data.data;
      return [];
    },
  });

  return (
    <div className="space-y-3.5 pb-6">
      <div className="pt-1">
        <h1 className="text-xl font-black tracking-tight text-foreground">Company Branches</h1>
        <p className="text-xs text-muted-foreground">{branches.length} registered office / {siteLabel.toLowerCase()} branch(es)</p>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading branches...</div>
      ) : isError ? (
        <Card className="rounded-xl p-6 text-center text-xs text-destructive space-y-2 border-destructive/30">
          <p>Unable to load company branches.</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </Card>
      ) : branches.length === 0 ? (
        <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
          <Building2 className="w-7 h-7 mx-auto mb-1.5 opacity-50" />
          No branches configured yet.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {branches.map((b: any) => (
            <Card key={b.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{b.name}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {b.city || b.address || "Office"}{b.state ? `, ${b.state}` : ""}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0">
                    {b.code || `BR-${b.id}`}
                  </Badge>
                </div>
                {b.gstin && (
                  <p className="text-[10px] font-mono text-muted-foreground">{taxIdLabel}: {b.gstin}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function MobileAuditLogsPage() {
  const { data: rawLogs, isLoading } = useListAuditLogs();
  const logs = Array.isArray(rawLogs) ? rawLogs : [];
  const [limit, setLimit] = useState(25);

  return (
    <div className="space-y-3.5 pb-6">
      <div className="pt-1">
        <h1 className="text-xl font-black tracking-tight text-foreground">Audit Logs</h1>
        <p className="text-xs text-muted-foreground">{logs.length} recorded workspace actions</p>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading audit history...</div>
      ) : logs.length === 0 ? (
        <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
          <Shield className="w-7 h-7 mx-auto mb-1.5 opacity-50" />
          No audit events recorded yet.
        </Card>
      ) : (
        <div className="space-y-2">
          {logs.slice(0, limit).map((log: any) => (
            <Card key={log.id} className="rounded-xl border-border/80">
              <CardContent className="p-3 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-foreground leading-snug">{log.activity}</p>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                    {log.status || "info"}
                  </Badge>
                </div>
                <p className="text-[10px] text-muted-foreground flex items-center justify-between gap-2">
                  <span className="capitalize">{log.resourceType || "system"}</span>
                  <span className="font-mono">
                    {log.createdAt ? format(new Date(log.createdAt), "dd MMM, h:mm a") : ""}
                  </span>
                </p>
              </CardContent>
            </Card>
          ))}
          {logs.length > limit && (
            <Button variant="outline" className="w-full rounded-xl text-xs" onClick={() => setLimit((n) => n + 25)}>
              Load More ({logs.length - limit} remaining)
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function MobileTaskTemplatesPage() {
  const { data: rawTemplates, isLoading } = useListTaskTemplates();
  const templates = Array.isArray(rawTemplates) ? rawTemplates : [];

  return (
    <div className="space-y-3.5 pb-6">
      <div className="pt-1">
        <h1 className="text-xl font-black tracking-tight text-foreground">Task Templates</h1>
        <p className="text-xs text-muted-foreground">{templates.length} reusable work checklists</p>
      </div>

      {isLoading ? (
        <div className="p-8 text-center text-xs text-muted-foreground">Loading templates...</div>
      ) : templates.length === 0 ? (
        <Card className="rounded-xl p-8 text-center text-xs text-muted-foreground">
          <Layers className="w-7 h-7 mx-auto mb-1.5 opacity-50" />
          No task templates defined yet.
        </Card>
      ) : (
        <div className="space-y-2.5">
          {templates.map((tpl: any) => (
            <Card key={tpl.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-foreground">{tpl.name}</p>
                  <Badge variant="secondary" className="text-[10px] shrink-0">
                    {tpl.projectType || tpl.category || "Standard"}
                  </Badge>
                </div>
                {tpl.description && (
                  <p className="text-[11px] text-muted-foreground line-clamp-2">{tpl.description}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
