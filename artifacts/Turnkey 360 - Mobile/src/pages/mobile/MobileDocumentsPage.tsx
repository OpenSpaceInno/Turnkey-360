import { useState, useMemo } from "react";
import { useListDocuments } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NewDocumentDialog } from "@/components/dialogs/communication-dialogs";
import { downloadAuthenticated } from "@/lib/authFetch";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { Search, Plus, FileText, Download, Eye, Compass, Image as ImageIcon } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { key: "all", label: "All" },
  { key: "drawing", label: "Drawings" },
  { key: "contract", label: "Contracts" },
  { key: "report", label: "Reports" },
  { key: "general", label: "Files" },
];

export default function MobileDocumentsPage() {
  const { data: documents, isLoading, isError, refetch } = useListDocuments();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);

  const filtered = useMemo(() => {
    const list = Array.isArray(documents) ? documents : [];
    const q = search.trim().toLowerCase();
    return list.filter((d) => {
      if (category !== "all" && (d.category || "").toLowerCase() !== category) {
        return false;
      }
      if (!q) return true;
      return (
        d.fileName.toLowerCase().includes(q) ||
        (d.projectName || "").toLowerCase().includes(q) ||
        (d.category || "").toLowerCase().includes(q)
      );
    });
  }, [documents, search, category]);

  const isImageFile = (name = "") => /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(name);

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">Drawings &amp; Files</h1>
          <p className="text-xs text-muted-foreground">{filtered.length} file(s)</p>
        </div>

        <NewDocumentDialog
          trigger={
            <Button size="sm" className="h-9 rounded-xl px-3 text-xs font-semibold gap-1">
              <Plus className="w-4 h-4" /> Upload
            </Button>
          }
        />
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search drawings, contracts, or site..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 h-10 bg-muted/40 rounded-xl text-sm border-border"
        />
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setCategory(c.key)}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition-all",
              category === c.key
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-muted/60 text-muted-foreground hover:bg-muted"
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-xs text-muted-foreground">Loading files...</div>
      ) : isError ? (
        <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
          <p>Unable to load documents.</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-border">
          No matching files found.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((doc) => {
            const Icon =
              doc.category === "drawing"
                ? Compass
                : isImageFile(doc.fileName)
                ? ImageIcon
                : FileText;
            return (
              <Card key={doc.id} className="rounded-xl border-border/80 bg-card shadow-2xs">
                <CardContent className="p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{doc.fileName}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {doc.projectName || "Workspace"} · Rev {doc.version ?? 1}
                        {doc.uploadedAt ? ` · ${format(new Date(doc.uploadedAt), "dd MMM")}` : ""}
                      </p>
                      <Badge variant="outline" className="text-[9px] capitalize mt-1 px-1.5 py-0">
                        {doc.category}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {doc.fileUrl && (
                      <>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 rounded-lg"
                          aria-label="Preview file"
                          onClick={() => setPreviewDoc(doc)}
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 rounded-lg"
                          aria-label="Download file"
                          onClick={() =>
                            doc.fileUrl &&
                            downloadAuthenticated(doc.fileUrl, {
                              filename: doc.fileName,
                              openInTab: true,
                            })
                          }
                        >
                          <Download className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(previewDoc)} onOpenChange={(o) => !o && setPreviewDoc(null)}>
        <DialogContent className="max-w-sm rounded-2xl p-4">
          <DialogHeader className="text-left">
            <DialogTitle className="text-sm font-bold truncate">{previewDoc?.fileName}</DialogTitle>
          </DialogHeader>
          {previewDoc && (
            <div className="space-y-3">
              {isImageFile(previewDoc.fileName) ? (
                <ResolvedImage
                  src={previewDoc.fileUrl}
                  alt={previewDoc.fileName}
                  className="w-full max-h-[55dvh] object-contain rounded-xl border bg-muted/20"
                />
              ) : (
                <div className="p-6 text-center rounded-xl bg-muted/40 border text-xs text-muted-foreground space-y-2">
                  <FileText className="w-8 h-8 mx-auto text-primary" />
                  <p>{previewDoc.fileName}</p>
                </div>
              )}
              <Button
                className="w-full rounded-xl text-xs gap-1.5"
                disabled={!previewDoc.fileUrl}
                onClick={() =>
                  previewDoc.fileUrl &&
                  downloadAuthenticated(previewDoc.fileUrl, {
                    filename: previewDoc.fileName,
                    openInTab: true,
                  })
                }
              >
                <Download className="w-4 h-4" />
                Open / Download File
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
