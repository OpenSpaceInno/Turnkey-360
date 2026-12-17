import { useState } from "react";
import { useListLeads } from "@workspace/api-client-react";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatMoney } from "@/lib/currency";
import { parseJsonResponseSafely, formatFriendlyErrorMessage } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { PwaKpiGrid, PwaKpiItem } from "../PwaKpiGrid";
import { RichNoteEditor } from "@/components/mobile/RichNoteEditor";
import { useToast } from "@/hooks/use-toast";
import {
  Target,
  TrendingUp,
  MapPin,
  ArrowUpRight,
  Camera,
  CheckCircle2,
} from "lucide-react";

const INR = (v: number) => formatMoney(v);

interface SalesManagerPwaViewProps {
  user: any;
  activeProject: any;
  onOpenProjectSheet: () => void;
}

export function SalesManagerPwaView(_props: SalesManagerPwaViewProps) {
  const { toast } = useToast();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const clientLabel = terminology.clientLabel || "Client";
  const { data: leadsRaw, refetch: refetchLeads } = useListLeads();
  const leads = Array.isArray(leadsRaw) ? leadsRaw : [];

  const [visitLead, setVisitLead] = useState<any | null>(null);
  const [visitAddress, setVisitAddress] = useState("");
  const [visitNotesHtml, setVisitNotesHtml] = useState("");
  const [visitPhotos, setVisitPhotos] = useState<string[]>([]);
  const [savingVisit, setSavingVisit] = useState(false);

  const activeLeads = (leads || []).filter((l: any) => l.status !== "lost");
  const wonLeads = (leads || []).filter((l: any) => l.status === "won");
  const pipelineVal = activeLeads.reduce((s: number, l: any) => s + Number(l.budgetEstimate || 0), 0);

  const handleLogSiteVisit = async () => {
    if (!visitLead) return;
    setSavingVisit(true);
    try {
      const res = await fetch(`/api/leads/${visitLead.id}/site-visits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          visitDate: new Date().toISOString().slice(0, 10),
          siteAddress: visitAddress || visitLead.location || `${clientLabel} ${siteLabel}`,
          observations: visitNotesHtml,
          photos: visitPhotos,
        }),
      });
      await parseJsonResponseSafely<any>(res);
      toast({
        title: `Feasibility Visit Logged`,
        description: `Observations saved for ${visitLead.customerName}.`,
      });
      setVisitLead(null);
      setVisitAddress("");
      setVisitNotesHtml("");
      setVisitPhotos([]);
      refetchLeads();
    } catch (err: any) {
      toast({ title: "Save Failed", description: formatFriendlyErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingVisit(false);
    }
  };

  const kpis: PwaKpiItem[] = [
    {
      id: "active-leads",
      title: "Active Leads",
      value: activeLeads.length,
      sub: `${wonLeads.length} won deals`,
      variant: "info",
      icon: Target,
    },
    {
      id: "pipeline-val",
      title: "Pipeline",
      value: INR(pipelineVal),
      sub: "Est. deal value",
      variant: "success",
      icon: TrendingUp,
    },
  ];

  return (
    <div className="space-y-4 pb-4">
      <Card className="rounded-2xl border-indigo-500/20 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white shadow-sm">
        <CardContent className="p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] text-indigo-300 font-semibold uppercase tracking-wider">
              Sales &amp; {clientLabel} Enquiry
            </p>
            <h2 className="text-base font-black">Leads &amp; {siteLabel} Visits</h2>
          </div>
          <Link href="/leads">
            <Button size="sm" className="h-8 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold gap-1">
              All Leads <ArrowUpRight className="w-3.5 h-3.5" />
            </Button>
          </Link>
        </CardContent>
      </Card>

      <PwaKpiGrid items={kpis} columns={2} />

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Priority Leads ({activeLeads.length})
          </h3>
          <Link href="/leads" className="text-xs font-semibold text-primary flex items-center gap-0.5">
            View All <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {activeLeads.length === 0 ? (
          <Card className="rounded-xl border-dashed">
            <CardContent className="p-4 text-center text-xs text-muted-foreground">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
              No active leads right now.
            </CardContent>
          </Card>
        ) : (
          activeLeads.slice(0, 3).map((lead: any) => (
            <Card key={lead.id} className="rounded-xl border-border/80">
              <CardContent className="p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-xs truncate">
                      {lead.customerName} {lead.company ? `• ${lead.company}` : ""}
                    </p>
                    <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {lead.location || "Location TBD"} • {INR(Number(lead.budgetEstimate || 0))}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] capitalize shrink-0">
                    {String(lead.status || "").replace(/_/g, " ")}
                  </Badge>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 h-9 rounded-xl text-xs font-semibold gap-1"
                    onClick={() => {
                      setVisitLead(lead);
                      setVisitAddress(lead.location || "");
                    }}
                  >
                    <Camera className="w-3.5 h-3.5 text-indigo-500" /> Log Site Visit
                  </Button>
                  <Link href={`/leads/${lead.id}`} className="flex-1">
                    <Button size="sm" className="w-full h-9 rounded-xl text-xs font-semibold">
                      BOQ & Convert
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Site Visit Rich Logger Modal */}
      <Dialog open={!!visitLead} onOpenChange={(o) => !o && setVisitLead(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Site Feasibility Visit — {visitLead?.customerName}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Record structured measurements, photos, and feasibility notes on site.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Site Address</Label>
              <Input
                value={visitAddress}
                onChange={(e) => setVisitAddress(e.target.value)}
                className="h-10 rounded-xl text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Feasibility Observations & Photos</Label>
              <RichNoteEditor
                value={visitNotesHtml}
                onChange={setVisitNotesHtml}
                attachments={visitPhotos}
                onAttachmentsChange={setVisitPhotos}
                showTagChips={false}
                placeholder="Note civil conditions, MEP shaft locations, slab height..."
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setVisitLead(null)} className="rounded-xl">
              Cancel
            </Button>
            <Button disabled={savingVisit} onClick={handleLogSiteVisit} className="rounded-xl font-semibold">
              Save Visit Log
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
