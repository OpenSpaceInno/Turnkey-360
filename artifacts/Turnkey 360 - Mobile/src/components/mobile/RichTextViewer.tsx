import { useMemo, useState } from "react";
import { sanitizeRichHtml } from "./RichNoteEditor";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface RichTextViewerProps {
  content?: string | null;
  className?: string;
}

const PHOTO_TAG_RE = /<p>\s*\[PHOTO_\d+:\s*([^\]]+)\]\s*<\/p>|\[PHOTO_\d+:\s*([^\]]+)\]/gi;
const INTERNAL_META_RE = /\[(DPR_META|ATTENDANCE_META|SUPERVISOR_LOG|STORE_GRN|STORE_ISSUE|SUBCON_CLAIM)\][\s\S]*?\[\/\1\]/gi;

function enhanceRichHtml(html: string): string {
  return html
    .replace(/(<(?:p|div|li)[^>]*>\s*)\[([xX✓])\]\s*([\s\S]*?)(<\/(?:p|div|li)>)/gi, "$1☑ <s>$3</s>$4")
    .replace(/(<(?:p|div|li)[^>]*>\s*)\[\s?\]\s*([\s\S]*?)(<\/(?:p|div|li)>)/gi, "$1☐ $2$3")
    .replace(/(^|<br\s*\/?>)\s*\[([xX✓])\]\s*([^<\n]*)/gi, "$1☑ <s>$3</s>")
    .replace(/(^|<br\s*\/?>)\s*\[\s?\]\s*([^<\n]*)/gi, "$1☐ $2")
    .replace(/(^|>|\s)\[([A-Z][A-Z0-9 _/-]{1,28})\](?=<|\s|$)/g, "$1<strong>[$2]</strong>");
}

/**
 * Safely renders rich HTML field notes, checklists, and extracted `[PHOTO_n: url]` thumbnails.
 */
export function RichTextViewer({ content, className }: RichTextViewerProps) {
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);

  const { safeHtml, photoUrls } = useMemo(() => {
    if (!content) return { safeHtml: "", photoUrls: [] as string[] };

    const stripped = content.replace(INTERNAL_META_RE, "").trim();
    if (!stripped) return { safeHtml: "", photoUrls: [] as string[] };

    const extractedPhotos: string[] = [];
    const withoutPhotoTags = stripped
      .replace(PHOTO_TAG_RE, (_match, g1, g2) => {
        const url = String(g1 || g2 || "").trim();
        if (url) extractedPhotos.push(url);
        return "";
      })
      .trim();

    if (!withoutPhotoTags) {
      return { safeHtml: "", photoUrls: extractedPhotos };
    }

    if (/<(p|div|strong|b|em|i|ul|ol|li|h2|h3|br)\b/i.test(withoutPhotoTags)) {
      return {
        safeHtml: sanitizeRichHtml(enhanceRichHtml(withoutPhotoTags)),
        photoUrls: extractedPhotos,
      };
    }

    const escaped = withoutPhotoTags
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|\s)\[([A-Z][A-Z0-9 _/-]{1,28})\](?=\s|$)/g, "$1<strong>[$2]</strong>")
      .replace(/^\[([xX✓])\]\s*(.*)$/gm, "<div>☑ <s>$2</s></div>")
      .replace(/^\[\s?\]\s*(.*)$/gm, "<div>☐ $1</div>")
      .replace(/\n/g, "<br />");

    return { safeHtml: sanitizeRichHtml(escaped), photoUrls: extractedPhotos };
  }, [content]);

  if (!safeHtml && photoUrls.length === 0) return null;

  return (
    <div className={cn("space-y-2", className)}>
      {safeHtml && (
        <div
          className="text-xs leading-relaxed text-foreground/90 break-words [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4 [&_h3]:font-bold [&_h3]:text-xs [&_h3]:mt-1 [&_p]:my-1 [&_strong]:font-bold"
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
      )}

      {photoUrls.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pt-1">
          {photoUrls.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={() => setPreviewSrc(url)}
              className="w-16 h-16 rounded-lg overflow-hidden border border-border shrink-0 bg-muted/40 hover:ring-2 hover:ring-primary/50"
            >
              <ResolvedImage
                src={url}
                alt={`Captured photo ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}

      <Dialog open={Boolean(previewSrc)} onOpenChange={(o) => !o && setPreviewSrc(null)}>
        <DialogContent className="max-w-sm rounded-2xl p-3">
          <DialogHeader className="text-left pb-1">
            <DialogTitle className="text-xs font-bold">Site Photo Preview</DialogTitle>
          </DialogHeader>
          {previewSrc && (
            <ResolvedImage
              src={previewSrc}
              alt="Site Photo"
              className="w-full max-h-[65dvh] object-contain rounded-xl bg-muted/20"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
