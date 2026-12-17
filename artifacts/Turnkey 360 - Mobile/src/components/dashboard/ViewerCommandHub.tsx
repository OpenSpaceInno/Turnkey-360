import { useState } from "react";
import { Link } from "wouter";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useGetDashboardSummary,
  useListProjects,
  useListDocuments,
  useListPunchListItems,
} from "@workspace/api-client-react";
import {
  Eye,
  Briefcase,
  Layers,
  ShieldCheck,
  CheckCircle2,
  Calendar,
  MapPin,
  Sparkles,
  Clock,
  ArrowUpRight,
  FileText,
  Download,
  Check,
  AlertCircle,
} from "lucide-react";
import { format } from "date-fns";
import { downloadAuthenticated } from "@/lib/authFetch";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { ClientTransparencyView } from "@/components/field/ClientTransparencyView";
import { useToast } from "@/hooks/use-toast";

export function ViewerCommandHub() {
  const { toast } = useToast();
  const { terminology, isModuleEnabled } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";
  const defectLabel = terminology.defectLabel || "Snag";
  const clientPortalLabel = terminology.clientPortalLabel || "Client Portal";
  const { data: summary } = useGetDashboardSummary();
  const { data: projects = [] } = useListProjects();
  const { data: documents = [] } = useListDocuments();
  const { data: punchItems = [] } = useListPunchListItems();

  const [activeTab, setActiveTab] = useState("portal");
  const [selectedPortalProjectId, setSelectedPortalProjectId] = useState<number>(0);
  const portalProjectId = selectedPortalProjectId || (projects[0] as any)?.id || 0;

  const resolvedSnags = punchItems.filter((i: any) => i.status === "resolved" || i.status === "closed");
  const complianceRate = punchItems.length > 0 ? Math.round((resolvedSnags.length / punchItems.length) * 100) : 100;

  return (
    <div className="space-y-6 w-full pb-10">
      {/* ── 1. Stakeholder Transparency Banner ── */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-slate-700/50 text-slate-300 border border-slate-600">
                <Eye className="w-5 h-5" />
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                {projectLabel} Transparency &amp; {clientPortalLabel}
              </h1>
              <Badge variant="outline" className="text-xs bg-slate-800 text-slate-300 border-slate-700">
                Stakeholder &amp; Client Oversight
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-slate-300">
              Real-time oversight across milestones, finish sign-offs, RFIs, billing transparency, and quality certification.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            <Link href="/projects">
              <Button size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl gap-1.5 cursor-pointer shadow-sm">
                <Briefcase className="w-4 h-4" /> All {projectLabel}s
              </Button>
            </Link>
          </div>
        </div>

        {/* Live Stakeholder Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-700/60 text-xs">
          <div>
            <span className="text-slate-400 block text-[11px]">Active {siteLabel}s</span>
            <span className="text-lg sm:text-xl font-bold text-white font-mono">
              {projects.length}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block text-[11px]">Quality & Safety Compliance</span>
            <span className="text-lg sm:text-xl font-bold text-emerald-400 font-mono">
              {complianceRate}%
            </span>
          </div>

          <div>
            <span className="text-slate-400 block text-[11px]">Approved GFC Drawings</span>
            <span className="text-lg sm:text-xl font-bold text-blue-400 font-mono">
              {documents.length}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block text-[11px]">Audit Classification</span>
            <span className="text-lg sm:text-xl font-bold text-slate-200 font-mono">
              ISO 9001 Compliant
            </span>
          </div>
        </div>
      </div>

      {/* ── 2. Operational Tabs ── */}
      <Card className="border shadow-sm">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-primary" />
              <div>
                <CardTitle className="text-base sm:text-lg font-bold">
                  Portfolio Health & Milestones
                </CardTitle>
                <CardDescription className="text-xs">
                  Active project status, scheduled completion dates, and verified field deliverables
                </CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <TabsList className="bg-muted/70 p-1 rounded-xl border border-border/80 flex-wrap h-auto gap-1">
              <TabsTrigger value="portal" className="gap-1.5 text-xs font-bold">
                <Eye className="w-3.5 h-3.5 text-primary" /> {clientPortalLabel} (RFIs &amp; Finishes)
              </TabsTrigger>

              <TabsTrigger value="projects" className="gap-1.5 text-xs font-bold">
                <Briefcase className="w-3.5 h-3.5" /> {projectLabel} Portfolios
                <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                  {projects.length}
                </Badge>
              </TabsTrigger>

              {isModuleEnabled("documents") && (
                <TabsTrigger value="drawings" className="gap-1.5 text-xs font-bold">
                  <FileText className="w-3.5 h-3.5 text-blue-500" /> Approved Drawings
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                    {documents.length}
                  </Badge>
                </TabsTrigger>
              )}

              {isModuleEnabled("quality") && (
                <TabsTrigger value="snags" className="gap-1.5 text-xs font-bold">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" /> {defectLabel}s &amp; Quality
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 font-mono">
                    {punchItems.length}
                  </Badge>
                </TabsTrigger>
              )}
            </TabsList>

            {/* TAB 0: Client Portal Dossier, Finishes, RFIs & Billing */}
            <TabsContent value="portal" className="space-y-3 pt-1">
              {projects.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                  No {projectLabel.toLowerCase()}s assigned yet.
                </div>
              ) : (
                <>
                  {projects.length > 1 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium text-muted-foreground">Viewing {projectLabel}:</span>
                      <select
                        value={portalProjectId}
                        onChange={(e) => setSelectedPortalProjectId(Number(e.target.value))}
                        className="h-8 px-3 rounded-lg border text-xs font-semibold bg-background"
                      >
                        {projects.map((p: any) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {portalProjectId > 0 && (
                    <ClientTransparencyView projectId={portalProjectId} />
                  )}
                </>
              )}
            </TabsContent>

            {/* TAB 1: Projects */}
            <TabsContent value="projects" className="space-y-3 pt-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map((p: any) => (
                  <Card key={p.id} className="p-4 sm:p-5 rounded-xl border bg-card hover:border-primary/40 transition-colors">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="min-w-0">
                        <h4 className="font-bold text-base text-foreground truncate">{p.name}</h4>
                        <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
                          <MapPin className="w-3.5 h-3.5 text-primary" /> {p.location || "Site"}
                        </p>
                      </div>
                      <Badge variant="outline" className="capitalize text-xs font-bold text-primary bg-primary/5 border-primary/20">
                        {p.status}
                      </Badge>
                    </div>

                    <div className="space-y-2 mt-3 pt-3 border-t border-border/70 text-xs">
                      <div className="flex justify-between text-muted-foreground">
                        <span className="font-medium">Overall Physical Completion</span>
                        <span className="font-bold text-foreground font-mono text-sm">{p.progress ?? 0}%</span>
                      </div>
                      <Progress value={p.progress ?? 0} className="h-2.5 rounded-full" />
                      
                      <div className="flex items-center justify-between text-xs pt-2">
                        <span className="text-muted-foreground">Client: <strong className="text-foreground">{p.clientName || "Direct"}</strong></span>
                        <Link href={`/projects/${p.id}`}>
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-primary gap-1">
                            <span>Open Project Dossier</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </TabsContent>

            {/* TAB 2: Drawings */}
            <TabsContent value="drawings" className="space-y-3 pt-1">
              <div className="space-y-2.5">
                {documents.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                    No approved drawings published yet for this project.
                  </div>
                ) : (
                  documents.slice(0, 10).map((doc: any) => (
                    <div
                      key={doc.id}
                      className="p-3.5 sm:p-4 rounded-xl border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs hover:border-blue-500/30 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <FileText className="w-4 h-4 text-blue-500 shrink-0" />
                          <span className="font-bold text-sm text-foreground truncate">{doc.fileName || doc.title || "Drawing"}</span>
                          <Badge variant="secondary" className="text-[10px] bg-blue-50 text-blue-700 border-blue-200 capitalize">
                            {doc.status || doc.category || "Document"}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          Category: <span className="capitalize">{doc.category || "drawing"}</span>
                          {doc.fileType ? ` • ${doc.fileType}` : ""}
                          {doc.fileSize ? ` • ${(doc.fileSize < 1048576 ? (doc.fileSize / 1024).toFixed(0) + " KB" : (doc.fileSize / 1048576).toFixed(1) + " MB")}` : ""}
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-2 shrink-0">
                        {doc.fileUrl ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5 text-xs text-blue-600 border-blue-200 hover:bg-blue-50"
                            onClick={() => {
                              void downloadAuthenticated(doc.fileUrl, {
                                filename: doc.fileName || "drawing",
                              }).catch((err: any) =>
                                toast({
                                  variant: "destructive",
                                  title: "Download failed",
                                  description: err?.message || "Could not download drawing.",
                                })
                              );
                            }}
                          >
                            <Download className="w-3.5 h-3.5" /> Download Drawing
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">File linked on site</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </TabsContent>

            {/* TAB 3: Snags */}
            <TabsContent value="snags" className="space-y-3 pt-1">
              <div className="space-y-2.5">
                {punchItems.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-50" />
                    <p className="font-semibold text-foreground">Zero active defects reported</p>
                    <p className="text-[11px] mt-0.5">Site execution is compliant with quality benchmarks.</p>
                  </div>
                ) : (
                  punchItems.slice(0, 10).map((item: any) => (
                    <div
                      key={item.id}
                      className="p-3.5 sm:p-4 rounded-xl border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-foreground truncate">{item.title}</span>
                          <Badge
                            variant="outline"
                            className={`text-[10px] capitalize font-bold ${
                              item.status === "resolved" || item.status === "closed"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {item.status}
                          </Badge>
                          {item.priority === "critical" && (
                            <Badge variant="destructive" className="text-[10px] uppercase">
                              Priority
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Location: {item.location || "Site"} • Trade / Category: <span className="capitalize">{item.category || "General"}</span>
                        </p>
                      </div>

                      <div className="shrink-0 text-xs">
                        {item.status === "resolved" || item.status === "closed" ? (
                          <span className="text-emerald-600 font-semibold flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> Rectified
                          </span>
                        ) : (
                          <span className="text-amber-600 font-medium flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> In Rectification
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

