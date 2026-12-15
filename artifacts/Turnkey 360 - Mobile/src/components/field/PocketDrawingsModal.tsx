import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  FileText,
  Search,
  ExternalLink,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  HardHat,
  Compass,
  Layers,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import { useListDocuments, useGetCurrentUser, type Document } from "@workspace/api-client-react";
import { downloadAuthenticated } from "@/lib/authFetch";
import { useToast } from "@/hooks/use-toast";

import { DrawingViewerWithPins } from "./DrawingViewerWithPins";

interface PocketDrawingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: number;
  projectName?: string;
}

function deriveDrawingDiscipline(doc: Document): string {
  const name = `${doc.fileName || ""} ${doc.category || ""}`.toLowerCase();
  if (/(struct|beam|col|slab|rebar|steel|found|frame)/.test(name)) return "Structural";
  if (/(elec|wire|wiring|power|light|panel|switch|solar|string)/.test(name)) return "Electrical";
  if (/(plumb|hvac|pipe|piping|duct|fire|sprink|sanitary|water)/.test(name)) return "Plumbing & MEP";
  if (/(arch|floor|elev|plan|layout|interior|joinery|furn|millwork|facade|finish)/.test(name)) return "Architectural";
  if (doc.category && doc.category.toLowerCase() !== "drawing") {
    return doc.category;
  }
  return "General Drawing";
}

export const PocketDrawingsModal: React.FC<PocketDrawingsModalProps> = ({
  open,
  onOpenChange,
  projectId,
  projectName = "Project Drawings",
}) => {
  const { toast } = useToast();
  const { data: user } = useGetCurrentUser();
  const { data: documents } = useListDocuments(
    { projectId },
    { query: { enabled: open && Boolean(projectId) } as any }
  );
  const role = (user?.activeRole as string) || "viewer";
  const canEdit = ["admin", "super_admin", "project_manager", "engineer", "qa_engineer"].includes(role);
  const [search, setSearch] = useState("");
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>("all");
  const [activeDrawing, setActiveDrawing] = useState<any | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Real project documents marked as drawings (no hardcoded sample blueprints)
  const allDrawings = (documents || [])
    .filter((d: Document) => d.category === "drawing" || (d.fileName && d.fileName.toLowerCase().includes("drawing")))
    .map((d: Document) => ({
      id: d.id,
      title: d.fileName,
      discipline: deriveDrawingDiscipline(d),
      revision: `Rev ${d.version ?? 1}`,
      date: d.uploadedAt ? new Date(d.uploadedAt).toLocaleDateString() : "Active",
      scale: "As Stated",
      author: d.uploadedByName || "Project Office",
      previewUrl: d.fileUrl || "",
    }));

  const filteredDrawings = allDrawings.filter((d) => {
    const matchesSearch = d.title.toLowerCase().includes(search.toLowerCase()) || d.discipline.toLowerCase().includes(search.toLowerCase());
    const matchesDiscipline = selectedDiscipline === "all" || d.discipline.toLowerCase().includes(selectedDiscipline.toLowerCase());
    return matchesSearch && matchesDiscipline;
  });

  const disciplines = ["all", "Structural", "Architectural", "Electrical", "Plumbing & MEP"];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-xl p-0 gap-0 overflow-hidden sm:rounded-2xl max-h-[92vh] flex flex-col">
          {/* Header */}
          <div className="bg-slate-900 text-white p-4 sm:p-5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  <Compass className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                    Pocket Site Drawings
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-300">
                    {projectName} • Approved Good For Construction (GFC) Blueprints
                  </DialogDescription>
                </div>
              </div>
              <Badge variant="outline" className="text-[10px] text-blue-400 border-blue-500/30 bg-blue-950/40">
                {documents ? "Project Synced" : "Loading..."}
              </Badge>
            </div>

            {/* Quick Search */}
            <div className="relative mt-3">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search slab, column, rebar, plumbing..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="bg-slate-800/80 border-slate-700 text-white placeholder:text-slate-400 pl-9 h-10 text-xs rounded-xl"
              />
            </div>

            {/* Discipline Filter Chips */}
            <div className="flex items-center gap-1.5 mt-2.5 overflow-x-auto pb-1 scrollbar-none">
              {disciplines.map((disc) => (
                <button
                  key={disc}
                  onClick={() => setSelectedDiscipline(disc)}
                  className={`text-[11px] px-2.5 py-1 rounded-lg font-semibold shrink-0 transition-colors ${
                    selectedDiscipline === disc
                      ? "bg-blue-600 text-white"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {disc === "all" ? "All Blueprints" : disc}
                </button>
              ))}
            </div>
          </div>

          {/* Body: Drawing Cards */}
          <div className="p-4 overflow-y-auto flex-1 space-y-3 bg-slate-50 dark:bg-slate-950/40">
            {filteredDrawings.length > 0 ? (
              filteredDrawings.map((drawing) => (
                <div
                  key={drawing.id}
                  onClick={() => {
                    setActiveDrawing(drawing);
                    setZoomLevel(1);
                  }}
                  className="p-3.5 rounded-xl border bg-card hover:bg-muted/40 transition-all shadow-xs cursor-pointer flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-600 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform overflow-hidden">
                      <Layers className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h4 className="text-xs sm:text-sm font-bold text-foreground leading-snug group-hover:text-blue-600 transition-colors">
                        {drawing.title}
                      </h4>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="font-semibold text-foreground/80">{drawing.discipline}</span>
                        <span>•</span>
                        <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">{drawing.revision}</span>
                        <span>•</span>
                        <span>{drawing.date}</span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5 text-muted-foreground group-hover:text-foreground">
                    <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs font-semibold rounded-lg gap-1">
                      <Maximize2 className="w-3.5 h-3.5" />
                      View
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-12 text-muted-foreground space-y-2">
                <FolderOpen className="w-8 h-8 mx-auto text-muted-foreground/60" />
                <p className="text-xs font-medium">No site drawings found matching "{search}".</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Full Drawing Viewer with Interactive Snag Pins */}
      <Dialog open={!!activeDrawing} onOpenChange={(o) => !o && setActiveDrawing(null)}>
        <DialogContent className="max-w-5xl p-4 gap-2 overflow-hidden sm:rounded-2xl max-h-[95vh] flex flex-col bg-background text-foreground border border-border">
          <div className="flex items-center justify-between border-b pb-2 mb-1 shrink-0">
            <div>
              <h3 className="text-sm font-bold truncate text-foreground">{activeDrawing?.title}</h3>
              <p className="text-xs text-muted-foreground">
                {activeDrawing?.discipline} • {activeDrawing?.revision} • Click anywhere to pin defects
              </p>
            </div>
            {activeDrawing?.previewUrl && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-3 text-xs gap-1.5"
                onClick={() =>
                  void downloadAuthenticated(activeDrawing.previewUrl, {
                    filename: activeDrawing.title,
                    openInTab: true,
                  }).catch((err: any) =>
                    toast({
                      variant: "destructive",
                      title: "Download failed",
                      description: err?.message || "Could not open drawing asset.",
                    })
                  )
                }
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </Button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto">
            {activeDrawing && (
              <DrawingViewerWithPins
                documentId={activeDrawing.id}
                projectId={projectId}
                documentTitle={activeDrawing.title}
                fileUrl={activeDrawing.previewUrl}
                canEdit={canEdit}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
