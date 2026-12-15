import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListProjects, useListUsers, getListCommunicationsQueryKey } from "@workspace/api-client-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RichNoteEditor, richHtmlToPlainText } from "@/components/mobile/RichNoteEditor";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { offlineFetch } from "@/lib/offlineQueue";
import { FileText, Loader2, Send } from "lucide-react";

interface QuickRichNoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProjectId?: number;
}

export function QuickRichNoteDialog({
  open,
  onOpenChange,
  defaultProjectId,
}: QuickRichNoteDialogProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { terminology, fieldOps } = useTenantConfig();
  const siteLabel = terminology.siteLabel || "Site";
  const projectLabel = terminology.projectLabel || "Project";
  const { data: rawProjects } = useListProjects();
  const { data: rawUsers } = useListUsers();
  const projects = Array.isArray(rawProjects) ? rawProjects : [];
  const users = Array.isArray(rawUsers) ? rawUsers : [];

  const [projectId, setProjectId] = useState<number>(defaultProjectId || 0);
  const [subject, setSubject] = useState("");
  const [noteHtml, setNoteHtml] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (defaultProjectId) {
      setProjectId(defaultProjectId);
    } else if (projects.length > 0 && !projectId) {
      setProjectId(projects[0].id);
    }
  }, [defaultProjectId, projects, projectId]);

  const handleSave = async () => {
    const plain = richHtmlToPlainText(noteHtml);
    if (!plain && attachments.length === 0) {
      toast({
        title: "Empty Site Note",
        description: "Please enter note details or attach a site photo.",
        variant: "destructive",
      });
      return;
    }

    const attachmentTags = attachments.map((u, idx) => `<p>[PHOTO_${idx + 1}: ${u}]</p>`).join("");
    const payload = {
      projectId: projectId || null,
      communicationType: "note",
      subject: subject.trim() || plain.split("\n")[0]?.slice(0, 72) || "Site Field Note",
      content: `${noteHtml}${attachmentTags}`,
    };

    setSaving(true);
    try {
      const result = await offlineFetch("/api/communications", {
        method: "POST",
        body: payload,
        label: `Site Note: ${payload.subject}`,
      });
      if (!result.ok) {
        throw new Error(result.data?.error || result.data?.message || "Failed to save rich site note");
      }
      if (result.queued) {
        toast({
          title: "Saved Offline",
          description: "Site note queued in IndexedDB and will sync automatically.",
        });
      } else {
        toast({
          title: "Site Note Published",
          description: "Saved to project communication log.",
        });
        queryClient.invalidateQueries({ queryKey: getListCommunicationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: ["/api/communications"] });
      }

      setSubject("");
      setNoteHtml("");
      setAttachments([]);
      onOpenChange(false);
    } catch (err: any) {
      toast({
        title: "Save failed",
        description: err?.message || "Could not publish note.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg rounded-2xl max-h-[90dvh] p-0 flex flex-col overflow-hidden gap-0 bg-background text-foreground">
        <DialogHeader className="px-4 sm:px-6 pt-4 pb-3 border-b border-border shrink-0 text-left bg-background">
          <DialogTitle className="flex items-center gap-2 text-base font-bold pr-6">
            <FileText className="w-4 h-4 text-primary shrink-0" />
            {siteLabel} Note / Field Instruction
          </DialogTitle>
          <DialogDescription className="text-xs">
            Write notes, checklists, or attach {siteLabel.toLowerCase()} photos
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 px-4 sm:px-6 py-3 flex-1 overflow-y-auto min-h-[200px] bg-background">
          <div className="space-y-1">
            <Label htmlFor="rich-note-project" className="text-xs font-semibold">{projectLabel} / {siteLabel}</Label>
            <select
              id="rich-note-project"
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-xl border border-input bg-background text-xs font-medium"
            >
              {projects.length === 0 && <option value={0}>No active assignments</option>}
              {projects.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="rich-note-subject" className="text-xs font-semibold">Title / Station</Label>
            <Input
              id="rich-note-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={fieldOps.noteSubjectPlaceholder}
              className="h-10 rounded-xl text-sm"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Notes & Photos</Label>
            <RichNoteEditor
              value={noteHtml}
              onChange={setNoteHtml}
              attachments={attachments}
              onAttachmentsChange={setAttachments}
              mentionOptions={users.map((u: any) => ({ id: u.id, name: u.name }))}
              placeholder={fieldOps.noteBodyPlaceholder}
            />
          </div>
        </div>

        <DialogFooter className="gap-2 px-4 sm:px-6 py-3 border-t border-border bg-muted/20 shrink-0 flex-row justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="rounded-xl flex-1 sm:flex-none"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-xl gap-1.5 font-semibold flex-1 sm:flex-none"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Save Note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
