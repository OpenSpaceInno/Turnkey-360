import { useState, useRef, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { uploadFileToServer } from "@/lib/uploadFile";
import { offlineFetch } from "@/lib/offlineQueue";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import {
  useListProjects,
  useListUsers,
  getListUsersQueryKey,
} from "@workspace/api-client-react";
import { AlertCircle, Camera, Check, Upload, Trash2 } from "lucide-react";

interface QuickPunchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: number;
}

const PRIORITIES = [
  { id: "low", label: "Low", color: "bg-slate-100 text-slate-700" },
  { id: "medium", label: "Medium", color: "bg-blue-100 text-blue-700" },
  { id: "high", label: "High", color: "bg-amber-100 text-amber-700" },
  { id: "critical", label: "Critical", color: "bg-rose-100 text-rose-700" },
];

export function QuickPunchDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: QuickPunchDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { terminology, fieldOps } = useTenantConfig();
  const defectLabel = terminology.defectLabel || "Issue";
  const siteLabel = terminology.siteLabel || "Site";
  const categories = fieldOps.defectCategories;
  const defectChips = fieldOps.defectChips;
  const { data: projects } = useListProjects();
  const { data: users } = useListUsers({ query: { queryKey: getListUsersQueryKey(), staleTime: 0, refetchOnMount: "always" } });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [projectId, setProjectId] = useState<number>(defaultProjectId || 0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(() => categories[0]?.id || "general");
  const [priority, setPriority] = useState("high");

  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === category)) {
      setCategory(categories[0]!.id);
    }
  }, [categories, category]);
  const [assignedToId, setAssignedToId] = useState<string>("none");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (defaultProjectId) {
      setProjectId(defaultProjectId);
    } else if (projects && projects.length > 0 && !projectId) {
      setProjectId(projects[0].id);
    }
  }, [defaultProjectId, projects, open]);

  const handleCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploadingPhoto(true);
    try {
      for (const file of Array.from(files)) {
        try {
          const uploaded = await uploadFileToServer(file);
          setPhotos((prev) => [...prev, uploaded.url]);
        } catch (err: any) {
          toast({
            title: "Photo upload failed",
            description: err?.message || `Failed to upload ${file.name}`,
            variant: "destructive",
          });
        }
      }
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) {
      toast({ title: "Please select a project", variant: "destructive" });
      return;
    }
    if (!title.trim()) {
      toast({ title: "Issue Title Required", variant: "destructive" });
      return;
    }

    const photoPayload =
      photos.length > 0
        ? `\n\n${photos.map((u, idx) => `[PHOTO_${idx + 1}: ${u}]`).join("\n")}`
        : "";
    const payload = {
      projectId,
      title: title.trim(),
      description: (description.trim() + photoPayload).trim() || "Captured via Mobile Field Ops",
      category: category as any,
      priority: priority as any,
      assignedToId: assignedToId && assignedToId !== "none" ? Number(assignedToId) : undefined,
    };

    setIsSubmitting(true);
    try {
      const result = await offlineFetch("/api/punch-list-items", {
        method: "POST",
        body: payload,
        label: `Defect/Snag: ${payload.title}`,
      });

      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Failed to record issue");
      }

      if (result.queued) {
        toast({
          title: "Saved Offline",
          description: "Defect report queued and will sync automatically when back online.",
        });
      } else {
        queryClient.invalidateQueries();
        toast({
          title: `${defectLabel} Logged`,
          description: `Recorded under ${category.replace(/_/g, " ").toUpperCase()} · Priority: ${priority}.`,
        });
      }

      onOpenChange(false);
      setTitle("");
      setDescription("");
      setPhotos([]);
    } catch (err: any) {
      toast({
        title: "Failed to record issue",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden sm:rounded-2xl max-h-[90vh] flex flex-col">
        <div className="bg-rose-950 text-white p-4 shrink-0">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-rose-500/20 text-rose-400 border border-rose-500/30">
              <AlertCircle className="w-4 h-4" />
            </span>
            <div>
              <DialogTitle className="text-base font-bold text-white">
                Log {siteLabel} {defectLabel}
              </DialogTitle>
              <DialogDescription className="text-xs text-rose-200">
                Instantly flag {defectLabel.toLowerCase()} items for rectification
              </DialogDescription>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3.5 overflow-y-auto flex-1 min-h-0">
          {/* Photo-First Camera Snapshot */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-foreground">📸 Photo Evidence</Label>
              <span className="text-[10px] text-muted-foreground">{photos.length} photo(s) captured</span>
            </div>

            <input
              type="file"
              accept="image/*"
              multiple
              ref={fileInputRef}
              onChange={handleCapture}
              className="hidden"
            />
            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={cameraInputRef}
              onChange={handleCapture}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => cameraInputRef.current?.click()}
                className="h-12 flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-xs border-none"
              >
                <Camera className="w-4 h-4" />
                <span className="text-xs">{uploadingPhoto ? "Uploading..." : "Take Site Photo"}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="h-12 flex items-center justify-center gap-2 border-dashed rounded-xl hover:border-rose-500"
              >
                <Upload className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs font-semibold">{uploadingPhoto ? "Uploading..." : "Gallery Upload"}</span>
              </Button>
            </div>

            {photos.length > 0 && (
              <div className="flex gap-2 overflow-x-auto py-1">
                {photos.map((p, idx) => (
                  <div key={idx} className="relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border">
                    <ResolvedImage src={p} alt="Defect" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-0.5 right-0.5 bg-black/70 text-white rounded-full p-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 1-Tap Defect Preset Chips */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">⚠️ 1-Tap {defectLabel} Presets (Zero Typing)</Label>
            <div className="flex flex-wrap gap-1">
              {defectChips.map((chip) => (
                <button
                  key={chip.text}
                  type="button"
                  onClick={() => {
                    setTitle(chip.text);
                    setCategory(chip.cat);
                    setPriority(chip.pri);
                  }}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-all ${
                    title === chip.text
                      ? "bg-rose-50 border-rose-500 text-rose-700 font-bold dark:bg-rose-950/40 dark:text-rose-300"
                      : "bg-card border-border hover:bg-muted text-foreground"
                  }`}
                >
                  {chip.text}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">{defectLabel} Headline *</Label>
            <Input
              placeholder={`e.g. ${defectChips[0]?.text || "Describe issue"} or tap preset above`}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-9 text-xs"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Project {siteLabel}</Label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(Number(e.target.value))}
                className="w-full h-9 px-2.5 rounded-lg border text-xs font-medium bg-background"
              >
                {(projects || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs font-medium bg-background"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Assign To (Engineer / Trade Contractor)</Label>
            <select
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border text-xs font-medium bg-background"
            >
              <option value="none">Unassigned</option>
              {(users || []).map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.name} {(u as any).designation ? `(${(u as any).designation})` : (u as any).activeRole ? `[${(u as any).activeRole}]` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Priority Chips */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Severity Rating</Label>
            <div className="grid grid-cols-4 gap-1.5">
              {PRIORITIES.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setPriority(p.id)}
                  className={`py-1.5 text-xs font-semibold rounded-lg border text-center transition-all ${
                    priority === p.id
                      ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 font-bold ring-1 ring-rose-500/30"
                      : "bg-card border-border text-muted-foreground"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Location / Instructions (Optional)</Label>
            <Textarea
              rows={2}
              placeholder={fieldOps.defectPlaceholder}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2 border-t">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
            >
              {isSubmitting ? "Saving..." : "Log Defect"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
