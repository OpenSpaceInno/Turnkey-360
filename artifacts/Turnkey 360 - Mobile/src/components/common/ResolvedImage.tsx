import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { ImageOff } from "lucide-react";
import { resolveMediaUrl } from "@/lib/authFetch";
import { cn } from "@/lib/utils";

interface ResolvedImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src?: string | null;
  fallbackClassName?: string;
}

/**
 * Renders an uploaded image reliably on both Web and Capacitor Android APKs by resolving
 * relative `/api/uploads/...` paths to the active backend origin and falling back to an
 * authenticated fetch blob URL if direct `<img>` loading fails.
 */
export function ResolvedImage({
  src,
  alt = "Site Photo",
  className,
  fallbackClassName,
  ...rest
}: ResolvedImageProps) {
  const resolvedSrc = resolveMediaUrl(src);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setBlobUrl(null);
    setFailed(false);
  }, [resolvedSrc]);

  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  const handleError = async () => {
    if (!resolvedSrc || resolvedSrc.startsWith("data:") || resolvedSrc.startsWith("blob:") || blobUrl) {
      setFailed(true);
      return;
    }
    try {
      const res = await fetch(resolvedSrc);
      if (!res.ok) {
        setFailed(true);
        return;
      }
      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        setFailed(true);
        return;
      }
      const nextUrl = URL.createObjectURL(blob);
      setBlobUrl(nextUrl);
    } catch {
      setFailed(true);
    }
  };

  if (!resolvedSrc || failed) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center bg-muted/60 text-muted-foreground p-2 text-center",
          fallbackClassName || className
        )}
      >
        <ImageOff className="w-4 h-4 opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={blobUrl || resolvedSrc}
      alt={alt}
      className={className}
      onError={handleError}
      {...rest}
    />
  );
}
