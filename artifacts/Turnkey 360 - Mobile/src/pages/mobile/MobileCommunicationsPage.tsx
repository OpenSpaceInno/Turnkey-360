import { useState, useMemo } from "react";
import { useListCommunications } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { RichTextViewer } from "@/components/mobile/RichTextViewer";
import { QuickRichNoteDialog } from "@/components/field/QuickRichNoteDialog";
import { useMobileProject } from "@/components/layout/mobile/MobileProjectContext";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { Search, Plus, MessageSquare, Mail, Phone, Users } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

export default function MobileCommunicationsPage() {
  const { activeProjectId, activeProject } = useMobileProject();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const { data: communications, isLoading, isError, refetch } = useListCommunications();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [siteScope, setSiteScope] = useState<"active" | "all">("active");
  const [noteDialogOpen, setNoteDialogOpen] = useState(false);

  const typeFilters = [
    { key: "all", label: "All" },
    { key: "note", label: `${siteLabel} Notes` },
    { key: "email", label: "Email" },
    { key: "phone", label: "Calls" },
    { key: "meeting", label: "Meetings" },
  ];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(communications) ? communications : []).filter((c) => {
      if (siteScope === "active" && activeProjectId && c.projectId != null && Number(c.projectId) !== Number(activeProjectId)) {
        return false;
      }
      if (typeFilter !== "all") {
        if (typeFilter === "note") {
          const ct = c.communicationType as string;
          if (ct !== "note" && ct !== "site_note") return false;
        } else if (c.communicationType !== typeFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        c.subject.toLowerCase().includes(q) ||
        (c.content || "").toLowerCase().includes(q) ||
        (c.projectName || "").toLowerCase().includes(q)
      );
    });
  }, [communications, search, typeFilter, siteScope, activeProjectId]);

  const getTypeIcon = (type: string) => {
    if (type === "email") return Mail;
    if (type === "phone") return Phone;
    if (type === "meeting") return Users;
    return MessageSquare;
  };

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">{siteLabel} Updates</h1>
          <p className="text-xs text-muted-foreground">{filtered.length} logged update(s)</p>
        </div>

        <Button
          size="sm"
          className="h-9 rounded-xl px-3 text-xs font-semibold gap-1"
          onClick={() => setNoteDialogOpen(true)}
        >
          <Plus className="w-4 h-4" /> {siteLabel} Note
        </Button>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={`Search notes, subjects, or ${siteLabel.toLowerCase()}...`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10 bg-muted/40 rounded-xl text-sm border-border"
        />
      </div>

      {activeProjectId && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSiteScope("active")}
            className={cn(
              "px-3 py-1 rounded-full text-[11px] font-medium transition-all truncate max-w-[200px]",
              siteScope === "active"
                ? "bg-primary/15 text-primary border border-primary/30 font-semibold"
                : "bg-muted/50 text-muted-foreground"
            )}
          >
            {activeProject?.name || `Active ${siteLabel}`}
          </button>
          <button
            type="button"
            onClick={() => setSiteScope("all")}
            className={cn(
              "px-3 py-1 rounded-full text-[11px] font-medium transition-all shrink-0",
              siteScope === "all"
                ? "bg-primary/15 text-primary border border-primary/30 font-semibold"
                : "bg-muted/50 text-muted-foreground"
            )}
          >
            All {siteLabel}s
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {typeFilters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setTypeFilter(f.key)}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition-all",
              typeFilter === f.key
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-muted/60 text-muted-foreground hover:bg-muted"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-xs text-muted-foreground">Loading site updates...</div>
      ) : isError ? (
        <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
          <p>Unable to load updates.</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center text-xs text-muted-foreground bg-card rounded-2xl border">
          No updates matching this filter.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((comm) => {
            const Icon = getTypeIcon(comm.communicationType);
            return (
              <Card key={comm.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{comm.subject}</p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          {comm.projectName || "Workspace"} ·{" "}
                          {comm.communicationDate
                            ? format(new Date(comm.communicationDate), "dd MMM, h:mm a")
                            : "Recent"}
                        </p>
                      </div>
                    </div>
                    <Badge variant="outline" className="text-[9px] capitalize shrink-0">
                      {(comm.communicationType as string) === "note" || (comm.communicationType as string) === "site_note"
                        ? `${siteLabel} Note`
                        : comm.communicationType}
                    </Badge>
                  </div>

                  {comm.content && <RichTextViewer content={comm.content} />}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {noteDialogOpen && (
        <QuickRichNoteDialog
          open={noteDialogOpen}
          onOpenChange={setNoteDialogOpen}
          defaultProjectId={activeProjectId}
        />
      )}
    </div>
  );
}
