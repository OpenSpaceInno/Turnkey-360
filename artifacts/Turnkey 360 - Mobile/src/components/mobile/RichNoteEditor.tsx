import { useRef, useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { uploadFileToServer } from "@/lib/uploadFile";
import { startVoiceDictation, type VoiceDictationController } from "@/lib/voiceDictation";
import { getTenantLocale } from "@/lib/currency";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  CheckSquare,
  Heading2,
  Camera,
  Image as ImageIcon,
  Mic,
  MicOff,
  AtSign,
  X,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "h2",
  "h3",
  "ul",
  "ol",
  "li",
  "blockquote",
  "code",
  "div",
  "span",
]);

/**
 * Sanitize user-authored rich HTML safely using DOMParser before rendering or submitting.
 */
export function sanitizeRichHtml(input: string): string {
  if (!input) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return input
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
      .replace(/on\w+\s*=/gi, "data-removed=");
  }

  const doc = new DOMParser().parseFromString(input, "text/html");
  const cleanNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(cleanNode).join("");

    if (!ALLOWED_TAGS.has(tag)) {
      return inner;
    }

    if (tag === "br") return "<br />";

    const dataChecklist =
      el.dataset?.checklist === "true" ? ' data-checklist="true"' : "";
    const dataTag = el.dataset?.siteTag
      ? ` data-site-tag="${el.dataset.siteTag.replace(/"/g, "")}"`
      : "";
    return `<${tag}${dataChecklist}${dataTag}>${inner}</${tag}>`;
  };

  return Array.from(doc.body.childNodes).map(cleanNode).join("").trim();
}

/**
 * Extract plain readable text from rich HTML for compact list previews and notifications.
 */
export function richHtmlToPlainText(input: string): string {
  if (!input) return "";
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h2|h3|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface RichNoteEditorProps {
  value: string;
  onChange: (htmlValue: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  attachments?: string[];
  onAttachmentsChange?: (urls: string[]) => void;
  mentionOptions?: { id: number; name: string }[];
  showTagChips?: boolean;
  showPhotoButton?: boolean;
  showVoiceButton?: boolean;
  className?: string;
}

export function RichNoteEditor({
  value,
  onChange,
  placeholder,
  minHeightClass = "min-h-[112px]",
  attachments = [],
  onAttachmentsChange,
  mentionOptions = [],
  showTagChips = true,
  showPhotoButton = true,
  showVoiceButton = true,
  className,
}: RichNoteEditorProps) {
  const { toast } = useToast();
  const { fieldOps } = useTenantConfig();
  const tagChips = fieldOps.noteTagChips;
  const effectivePlaceholder = placeholder || fieldOps.noteBodyPlaceholder;
  const editorRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const voiceRef = useRef<VoiceDictationController | null>(null);
  const isInternalChange = useRef(false);

  const [listening, setListening] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showMentions, setShowMentions] = useState(false);

  // Sync external value changes (e.g., reset form or preset load) into editable surface
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (isInternalChange.current) {
      isInternalChange.current = false;
      return;
    }
    const sanitized = value.includes("<") ? sanitizeRichHtml(value) : value.replace(/\n/g, "<br />");
    if (el.innerHTML !== sanitized) {
      el.innerHTML = sanitized;
    }
  }, [value]);

  const emitEditorChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    isInternalChange.current = true;
    const clean = sanitizeRichHtml(el.innerHTML);
    onChange(clean);
  }, [onChange]);

  const execFormat = (command: string, val?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand(command, false, val);
    } catch {
      // Fallback ignored on non-standard browsers
    }
    emitEditorChange();
  };

  const insertHtmlSnippet = (snippetHtml: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      const ok = document.execCommand("insertHTML", false, snippetHtml);
      if (!ok) {
        el.innerHTML = `${el.innerHTML}${el.innerHTML ? "<br />" : ""}${snippetHtml}`;
      }
    } catch {
      el.innerHTML = `${el.innerHTML}${el.innerHTML ? "<br />" : ""}${snippetHtml}`;
    }
    emitEditorChange();
  };

  useEffect(() => {
    return () => {
      voiceRef.current?.stop();
    };
  }, []);

  const toggleVoiceInput = () => {
    if (listening && voiceRef.current) {
      voiceRef.current.stop();
      voiceRef.current = null;
      setListening(false);
      return;
    }

    voiceRef.current = startVoiceDictation({
      lang: getTenantLocale(),
      prompt: "Speak your site note...",
      continuous: true,
      onStart: () => setListening(true),
      onResult: (transcript) => {
        if (transcript.trim()) {
          insertHtmlSnippet(`${transcript.trim()} `);
          toast({
            title: "Voice Added",
            description: `Captured: "${transcript.trim()}"`,
          });
        }
      },
      onError: (friendly) => {
        toast({
          title: "Voice Input",
          description: friendly,
          variant: "destructive",
        });
      },
      onEnd: () => {
        voiceRef.current = null;
        setListening(false);
      },
    });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onAttachmentsChange) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadFileToServer(file);
      onAttachmentsChange([...attachments, uploaded.url]);
      toast({ title: "Photo attached", description: uploaded.name });
    } catch (err: any) {
      toast({
        title: "Photo upload failed",
        description: err?.message || "Could not upload image",
        variant: "destructive",
      });
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
      if (cameraRef.current) cameraRef.current.value = "";
      if (galleryRef.current) galleryRef.current.value = "";
    }
  };

  return (
    <div className={cn("rounded-xl border border-border bg-card overflow-hidden", className)}>
      {/* Sticky Formatting Toolbar */}
      <div className="flex items-center gap-1 flex-wrap px-2 py-1.5 bg-muted/40 border-b border-border">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 rounded-lg"
          onClick={() => execFormat("bold")}
          title="Bold"
        >
          <Bold className="w-3.5 h-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 rounded-lg"
          onClick={() => execFormat("italic")}
          title="Italic"
        >
          <Italic className="w-3.5 h-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 rounded-lg"
          onClick={() => execFormat("formatBlock", "h3")}
          title="Section Heading"
        >
          <Heading2 className="w-3.5 h-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 rounded-lg"
          onClick={() => execFormat("insertUnorderedList")}
          title="Bullet List"
        >
          <List className="w-3.5 h-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 rounded-lg"
          onClick={() => execFormat("insertOrderedList")}
          title="Numbered List"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0 rounded-lg"
          onClick={() => insertHtmlSnippet("<p>[ ] Checklist item</p>")}
          title="Checklist Item"
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </Button>

        {mentionOptions.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 rounded-lg"
            onClick={() => setShowMentions((s) => !s)}
            title="Tag Team Member"
          >
            <AtSign className="w-3.5 h-3.5" />
          </Button>
        )}

        <div className="ml-auto flex items-center gap-1">
          {showVoiceButton && (
            <Button
              type="button"
              variant={listening ? "destructive" : "outline"}
              size="sm"
              className="h-8 px-2.5 rounded-lg gap-1 text-[11px] font-semibold"
              onClick={toggleVoiceInput}
              title="Voice Dictation"
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-rose-500" />}
              <span>{listening ? "Stop" : "Mic"}</span>
            </Button>
          )}

          {showPhotoButton && onAttachmentsChange && (
            <>
              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <input
                ref={galleryRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoUpload}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 px-2.5 rounded-lg gap-1 text-[11px] font-semibold"
                disabled={uploadingPhoto}
                onClick={() => cameraRef.current?.click()}
              >
                {uploadingPhoto ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-primary" />
                )}
                <span>Camera</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 rounded-lg gap-1 text-[11px]"
                disabled={uploadingPhoto}
                onClick={() => galleryRef.current?.click()}
                title="Choose Photo from Gallery"
              >
                <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Quick Mention Dropdown */}
      {showMentions && mentionOptions.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap px-2.5 py-1.5 bg-primary/5 border-b border-border">
          {mentionOptions.slice(0, 8).map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => {
                insertHtmlSnippet(`<strong>@${u.name}</strong> `);
                setShowMentions(false);
              }}
              className="text-[11px] px-2 py-0.5 rounded-full bg-background border border-border hover:border-primary text-foreground font-medium"
            >
              @{u.name}
            </button>
          ))}
        </div>
      )}

      {/* Site Quick Tag Chips */}
      {showTagChips && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-2.5 py-1.5 border-b border-border/60 bg-background">
          {tagChips.map((chip) => (
            <Badge
              key={chip.badge}
              variant="secondary"
              onClick={() => insertHtmlSnippet(`<p>${chip.prefix}</p>`)}
              className="cursor-pointer shrink-0 text-[10px] font-semibold px-2 py-0.5 hover:bg-primary/15 hover:text-primary active:scale-95 transition-all"
            >
              {chip.label}
            </Badge>
          ))}
        </div>
      )}

      {/* ContentEditable Rich Text Surface */}
      <div className="relative bg-background">
        {!richHtmlToPlainText(value) && (
          <div className="pointer-events-none absolute top-2.5 left-3 right-3 text-xs text-muted-foreground/70">
            {effectivePlaceholder}
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitEditorChange}
          onBlur={emitEditorChange}
          className={cn(
            "w-full px-3 py-2.5 text-sm leading-relaxed text-foreground bg-background max-h-[210px] overflow-y-auto focus:outline-none prose prose-sm dark:prose-invert max-w-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h3]:font-bold [&_h3]:text-sm [&_p]:my-1",
            minHeightClass
          )}
        />
      </div>

      {/* Inline Photo Strip */}
      {attachments.length > 0 && onAttachmentsChange && (
        <div className="flex items-center gap-2 overflow-x-auto px-3 py-2 border-t border-border/60 bg-muted/20">
          {attachments.map((url, idx) => (
            <div key={`${url}-${idx}`} className="relative shrink-0 group">
              <ResolvedImage
                src={url}
                alt={`Attachment ${idx + 1}`}
                className="w-14 h-14 object-cover rounded-lg border border-border"
              />
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => onAttachmentsChange(attachments.filter((_, i) => i !== idx))}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
