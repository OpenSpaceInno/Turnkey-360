import { useState, useMemo, useEffect } from "react";
import { useListDocuments } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Plus, FileText, Search, Download, Eye, ExternalLink, Image as ImageIcon, Compass, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { format } from "date-fns";
import { NewDocumentDialog } from "@/components/dialogs/communication-dialogs";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { authFetch, downloadAuthenticated } from "@/lib/authFetch";
import { useToast } from "@/hooks/use-toast";

export default function Documents() {
  const { toast } = useToast();
  const { data: documents, isLoading, isError, refetch } = useListDocuments();
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (!documents) return [];
    let list = documents;

    if (selectedCategory !== "all") {
      list = list.filter((d) => d.category?.toLowerCase() === selectedCategory.toLowerCase());
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (d) =>
          d.fileName.toLowerCase().includes(q) ||
          (d.projectName ?? "").toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
      );
    }

    return list;
  }, [documents, search, selectedCategory]);

  const categories = [
    { key: "all", label: "All Documents" },
    { key: "drawing", label: "Drawings & Blueprints" },
    { key: "contract", label: "Contracts & Agreements" },
    { key: "report", label: "Site Reports & Audits" },
    { key: "general", label: "General Files" },
  ];

  const isImageFile = (name: string = "") => {
    return /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(name);
  };

  const isPdfFile = (name: string = "") => {
    return /\.pdf$/i.test(name);
  };

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setPreviewBlobUrl(null);
    if (!previewDoc?.fileUrl || isImageFile(previewDoc.fileName) || /\.(dwg|dxf|rvt|ifc|step|stp)$/i.test(previewDoc.fileName || "")) {
      return;
    }
    authFetch(previewDoc.fileUrl)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(createdUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewDoc]);

  const handleDownload = (url: string, filename?: string, openInTab = false) => {
    void downloadAuthenticated(url, { filename, openInTab }).catch((err: any) =>
      toast({
        variant: "destructive",
        title: openInTab ? "Unable to open document" : "Download failed",
        description: err?.message || "Could not load document.",
      })
    );
  };

  const isCadFile = (name: string = "") => {
    return /\.(dwg|dxf|rvt|ifc)$/i.test(name);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Documents & Drawings</h1>
          <p className="text-muted-foreground text-sm">
            Central repository for architectural blueprints, contracts, site test reports, and compliance files.
          </p>
        </div>
        <NewDocumentDialog
          trigger={
            <Button className="shrink-0 gap-2 font-bold shadow-2xs">
              <Plus className="h-4 w-4" /> Upload Document
            </Button>
          }
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {categories.map((cat) => (
            <Button
              key={cat.key}
              variant={selectedCategory === cat.key ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedCategory(cat.key)}
              className="h-8 text-xs font-semibold rounded-lg shrink-0"
            >
              {cat.label}
            </Button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search documents or sites..."
            className="pl-8 h-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Documents Table */}
      {isError && (
        <div className="p-4 rounded-xl border border-destructive/30 bg-destructive/5 flex items-center justify-between gap-2 text-xs text-destructive">
          <span>Unable to load documents.</span>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      )}
      <div className="rounded-xl border bg-card overflow-hidden overflow-x-auto shadow-2xs">
        <table className="w-full min-w-[720px] text-sm text-left">
          <thead className="bg-muted/50 text-muted-foreground border-b text-xs">
            <tr>
              <th className="px-4 py-3 font-semibold">Document / Drawing</th>
              <th className="px-4 py-3 font-semibold">Project Site</th>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Uploaded</th>
              <th className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y text-xs">
            {filtered.map((doc) => {
              const hasFile = Boolean(doc.fileUrl);
              return (
                <tr key={doc.id} className="hover:bg-muted/40 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        {isImageFile(doc.fileName) ? (
                          <ImageIcon className="h-4 w-4" />
                        ) : isCadFile(doc.fileName) ? (
                          <Compass className="h-4 w-4" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        {hasFile ? (
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="font-semibold text-primary hover:underline text-left truncate block max-w-sm text-xs cursor-pointer"
                          >
                            {doc.fileName}
                          </button>
                        ) : (
                          <span className="font-semibold text-foreground truncate block max-w-sm">{doc.fileName}</span>
                        )}
                        {doc.fileType && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {doc.fileType}
                            {doc.fileSize
                              ? ` · ${doc.fileSize < 1048576
                                ? (doc.fileSize / 1024).toFixed(0) + " KB"
                                : (doc.fileSize / 1048576).toFixed(1) + " MB"
                              }`
                              : ""}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{doc.projectName || "All Projects"}</td>
                  <td className="px-4 py-3">
                    <Badge variant="outline" className="capitalize text-[11px] font-medium">
                      {doc.category}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={doc.status === "active" ? "default" : "secondary"}
                      className="capitalize text-[10px]"
                    >
                      {doc.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-[11px]">
                    {format(new Date(doc.uploadedAt), "MMM d, yyyy")}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {hasFile ? (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewDoc(doc)}
                            className="h-7 px-2 text-xs gap-1 text-primary border-primary/20 hover:bg-primary/5"
                          >
                            <Eye className="w-3.5 h-3.5" /> Preview
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                            onClick={() => handleDownload(doc.fileUrl!, doc.fileName || "document")}
                          >
                            <Download className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      ) : (
                        <span className="text-[11px] text-muted-foreground italic">No file</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filtered.length && !isLoading && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground border-dashed border-t">
                  <FileText className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="font-semibold">{search ? "No documents match your search." : "No documents found."}</p>
                  <p className="text-xs mt-1">Upload blueprints, drawings, approvals, and contracts above.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ── Document Inline Preview Modal ── */}
      <Dialog open={!!previewDoc} onOpenChange={(open) => !open && setPreviewDoc(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
          {previewDoc && (
            <>
              <DialogHeader className="p-4 border-b bg-muted/20 flex flex-row items-center justify-between space-y-0 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0 pr-4">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    {isImageFile(previewDoc.fileName) ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-sm font-bold truncate">
                      {previewDoc.fileName}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground truncate">
                      {previewDoc.projectName} • Category: {previewDoc.category}
                      {previewDoc.fileSize ? ` • ${(previewDoc.fileSize / 1024).toFixed(0)} KB` : ""}
                    </DialogDescription>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => handleDownload(previewDoc.fileUrl, previewDoc.fileName)}
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => handleDownload(previewDoc.fileUrl, previewDoc.fileName, true)}
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Open Tab
                  </Button>
                </div>
              </DialogHeader>

              {/* Preview Content Area */}
              <div className="flex-1 min-h-0 overflow-auto p-4 bg-slate-950/5 flex items-center justify-center">
                {isImageFile(previewDoc.fileName) ? (
                  <div className="max-w-full max-h-[70vh] flex items-center justify-center">
                    <ResolvedImage
                      src={previewDoc.fileUrl}
                      alt={previewDoc.fileName}
                      className="max-w-full max-h-[70vh] object-contain rounded-lg shadow-sm border bg-white"
                    />
                  </div>
                ) : isPdfFile(previewDoc.fileName) ? (
                  previewBlobUrl ? (
                    <iframe
                      src={previewBlobUrl}
                      title={previewDoc.fileName}
                      className="w-full h-[65vh] rounded-lg border bg-white shadow-sm"
                    />
                  ) : (
                    <div className="text-xs text-muted-foreground">Loading document preview...</div>
                  )
                ) : isCadFile(previewDoc.fileName) ? (
                  <div className="max-w-md p-8 text-center bg-card rounded-2xl border shadow-sm space-y-3">
                    <div className="w-16 h-16 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mx-auto">
                      <Compass className="w-8 h-8" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-foreground">AutoCAD / BIM Blueprint Asset</h4>
                      <p className="text-xs text-muted-foreground mt-1">
                        Vector CAD files require dedicated native CAD/DWG viewer tooling. You can download the drawing file or open it in the Pocket Drawings mobile viewer.
                      </p>
                    </div>
                    <div className="pt-2">
                      <Button
                        size="sm"
                        className="w-full font-bold gap-1.5"
                        onClick={() => handleDownload(previewDoc.fileUrl, previewDoc.fileName)}
                      >
                        <Download className="w-4 h-4" /> Download CAD Source File
                      </Button>
                    </div>
                  </div>
                ) : (
                  previewBlobUrl ? (
                    <iframe
                      src={previewBlobUrl}
                      title={previewDoc.fileName}
                      className="w-full h-[65vh] rounded-lg border bg-white shadow-sm"
                    />
                  ) : (
                    <div className="text-xs text-muted-foreground">Loading document preview...</div>
                  )
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
