import { useState, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateCommunication,
  useCreateMeeting,
  useCreateDocument,
  useListProjects,
  getListCommunicationsQueryKey,
  getListMeetingsQueryKey,
  getListDocumentsQueryKey,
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
import { UploadCloud, FileText, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { uploadFileToServer } from "@/lib/uploadFile";
import { useTenantConfig } from "@/hooks/useTenantConfig";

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

const nowLocal = (): string => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export function NewCommunicationDialog({
  trigger,
}: {
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const { toast } = useToast();
  const { terminology } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const create = useCreateCommunication();
  const { data: projects } = useListProjects();

  const [form, setForm] = useState({
    projectId: "none",
    communicationType: "email",
    subject: "",
    content: "",
    communicationDate: nowLocal(),
    participants: "",
  });

  const submit = async () => {
    if (!form.subject.trim() || !form.communicationDate) return;
    try {
      await create.mutateAsync({
        data: {
          projectId:
            form.projectId && form.projectId !== "none"
              ? Number(form.projectId)
              : null,
          communicationType: form.communicationType as any,
          subject: form.subject,
          content: form.content || null,
          communicationDate: new Date(form.communicationDate).toISOString(),
          participants: form.participants || null,
        },
      });
      await qc.invalidateQueries({
        queryKey: getListCommunicationsQueryKey(),
      });
      toast({ title: "Communication logged" });
      setOpen(false);
      setForm({
        projectId: "none",
        communicationType: "email",
        subject: "",
        content: "",
        communicationDate: nowLocal(),
        participants: "",
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Failed to log communication",
        description: err?.data?.error || err?.message || "Please try again.",
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Log Communication</DialogTitle>
          <DialogDescription>
            Record an email, phone call, or interaction with a stakeholder.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <Field label="Project">
            <Select
              value={form.projectId}
              onValueChange={(v) => setForm({ ...form, projectId: v })}
            >
              <SelectTrigger>
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">General</SelectItem>
                {projects?.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Type *">
            <Select
              value={form.communicationType}
              onValueChange={(v) =>
                setForm({ ...form, communicationType: v })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="phone">Phone</SelectItem>
                <SelectItem value="meeting">Meeting</SelectItem>
                <SelectItem value="note">{siteLabel} Note</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Subject *">
              <Input
                value={form.subject}
                onChange={(e) =>
                  setForm({ ...form, subject: e.target.value })
                }
                placeholder="Site walkthrough — Floor 4 fit-out"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="When *">
              <Input
                type="datetime-local"
                value={form.communicationDate}
                onChange={(e) =>
                  setForm({ ...form, communicationDate: e.target.value })
                }
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Participants">
              <Input
                value={form.participants}
                onChange={(e) =>
                  setForm({ ...form, participants: e.target.value })
                }
                placeholder="Comma-separated names"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Notes / content">
              <Textarea
                value={form.content}
                onChange={(e) =>
                  setForm({ ...form, content: e.target.value })
                }
                rows={4}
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
              !form.subject.trim() ||
              !form.communicationDate ||
              create.isPending
            }
          >
            {create.isPending ? "Saving..." : "Log communication"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewMeetingDialog({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const create = useCreateMeeting();
  const { data: projects } = useListProjects();

  const [form, setForm] = useState({
    projectId: "",
    title: "",
    meetingDate: nowLocal(),
    duration: "60",
    location: "",
    agenda: "",
    participants: "",
  });

  const submit = async () => {
    if (!form.projectId || !form.title.trim() || !form.meetingDate) return;
    await create.mutateAsync({
      data: {
        projectId: Number(form.projectId),
        title: form.title,
        meetingDate: new Date(form.meetingDate).toISOString(),
        duration: form.duration ? Number(form.duration) : null,
        location: form.location || null,
        agenda: form.agenda || null,
        participants: form.participants || null,
      },
    });
    await qc.invalidateQueries({ queryKey: getListMeetingsQueryKey() });
    setOpen(false);
    setForm({
      projectId: "",
      title: "",
      meetingDate: nowLocal(),
      duration: "60",
      location: "",
      agenda: "",
      participants: "",
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Schedule Meeting</DialogTitle>
          <DialogDescription>
            Set up a meeting with the project team or stakeholders.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
          <div className="sm:col-span-2">
            <Field label="Title *">
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Weekly project review"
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
                {projects?.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Duration (minutes)">
            <Input
              type="number"
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: e.target.value })}
              placeholder="60"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="When *">
              <Input
                type="datetime-local"
                value={form.meetingDate}
                onChange={(e) =>
                  setForm({ ...form, meetingDate: e.target.value })
                }
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Location">
              <Input
                value={form.location}
                onChange={(e) =>
                  setForm({ ...form, location: e.target.value })
                }
                placeholder="Site office / Google Meet link"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Participants">
              <Input
                value={form.participants}
                onChange={(e) =>
                  setForm({ ...form, participants: e.target.value })
                }
                placeholder="Comma-separated names"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Agenda">
              <Textarea
                value={form.agenda}
                onChange={(e) =>
                  setForm({ ...form, agenda: e.target.value })
                }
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
              !form.projectId ||
              !form.title.trim() ||
              !form.meetingDate ||
              create.isPending
            }
          >
            {create.isPending ? "Scheduling..." : "Schedule meeting"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NewDocumentDialog({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();
  const create = useCreateDocument();
  const { data: projects } = useListProjects();

  const [form, setForm] = useState({
    projectId: "",
    fileName: "",
    fileType: "",
    fileUrl: "",
    category: "general",
    status: "active",
  });
  const [fileData, setFileData] = useState<{
    name: string;
    size: number;
    type: string;
    url: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = async (file: File) => {
    const ext = file.name.split(".").pop()?.toUpperCase() || "FILE";
    const lowerName = file.name.toLowerCase();

    let detectedCategory = form.category;
    if (
      lowerName.includes("dwg") ||
      lowerName.includes("dxf") ||
      lowerName.includes("drawing") ||
      lowerName.includes("plan") ||
      lowerName.includes("blueprint") ||
      lowerName.includes("layout")
    ) {
      detectedCategory = "drawing";
    } else if (
      lowerName.includes("contract") ||
      lowerName.includes("agreement") ||
      lowerName.includes("nda")
    ) {
      detectedCategory = "contract";
    } else if (
      lowerName.includes("report") ||
      lowerName.includes("dpr") ||
      lowerName.includes("audit")
    ) {
      detectedCategory = "report";
    }

    try {
      const uploaded = await uploadFileToServer(file);
      setFileData(uploaded);
      setForm((prev) => ({
        ...prev,
        fileName: file.name,
        fileType: uploaded.type,
        fileUrl: uploaded.url,
        category: detectedCategory,
      }));
    } catch (err: any) {
      toast({
        title: "Upload failed",
        description: err?.message || "Failed to upload file",
        variant: "destructive",
      });
    }
  };

  const submit = async () => {
    if (!form.projectId || !form.fileName.trim()) return;
    await create.mutateAsync({
      data: {
        projectId: Number(form.projectId),
        fileName: form.fileName,
        fileType: form.fileType || fileData?.type || null,
        fileSize: fileData?.size || null,
        fileUrl: form.fileUrl || fileData?.url || null,
        category: form.category as
          | "general"
          | "contract"
          | "drawing"
          | "report"
          | "other",
        status: form.status as "draft" | "active" | "archived",
      },
    });
    await qc.invalidateQueries({ queryKey: getListDocumentsQueryKey() });
    setOpen(false);
    setForm({
      projectId: "",
      fileName: "",
      fileType: "",
      fileUrl: "",
      category: "general",
      status: "active",
    });
    setFileData(null);
  };

  const formatFileSize = (bytes?: number | null) => {
    if (!bytes || bytes <= 0) return "";
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload Drawing or Document</DialogTitle>
          <DialogDescription>
            Select a file or enter details to link drawings, blueprints, or contracts to a project.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* File Upload Dropzone */}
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
              accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg,.zip,.cad,.docx,.xlsx"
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
                  <p className="text-sm font-medium">Click to browse or drop drawing/document here</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Supports PDF, DWG, DXF, PNG, JPG, CAD, ZIP, DOCX (up to 50MB)
                  </p>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Field label="File name *">
                <Input
                  value={form.fileName}
                  onChange={(e) =>
                    setForm({ ...form, fileName: e.target.value })
                  }
                  placeholder="Floor 4 — Electrical layout v3.pdf"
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
                  {projects?.map((p) => (
                    <SelectItem key={p.id} value={String(p.id)}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Category">
              <Select
                value={form.category}
                onValueChange={(v) => setForm({ ...form, category: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">General</SelectItem>
                  <SelectItem value="contract">Contract</SelectItem>
                  <SelectItem value="drawing">Drawing</SelectItem>
                  <SelectItem value="report">Report</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="File type">
              <Input
                value={form.fileType}
                onChange={(e) => setForm({ ...form, fileType: e.target.value })}
                placeholder="pdf / dwg / xlsx"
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
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </Field>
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
            onClick={submit}
            disabled={
              !form.projectId || !form.fileName.trim() || create.isPending
            }
          >
            {create.isPending ? "Uploading..." : "Upload document"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
