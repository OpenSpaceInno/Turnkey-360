function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function hasImageExtension(name: string): boolean {
  return /\.(jpe?g|png|webp|heic|heif|bmp)$/i.test(name);
}

function ensureSafeFilename(rawName: string, contentType: string): string {
  const trimmed = (rawName || "").trim() || `photo_${Date.now()}.jpg`;
  if (trimmed.includes(".")) return trimmed;
  if (contentType.includes("png")) return `${trimmed}.png`;
  if (contentType.includes("webp")) return `${trimmed}.webp`;
  if (contentType.includes("pdf")) return `${trimmed}.pdf`;
  return `${trimmed}.jpg`;
}

async function compressImageIfNeeded(
  file: File,
  maxDimension = 1440,
  quality = 0.76
): Promise<{ dataUrl: string; filename: string; contentType: string }> {
  const safeName = ensureSafeFilename(file.name, file.type || "");
  const isCompressibleImage =
    (file.type.startsWith("image/") || hasImageExtension(safeName)) &&
    !file.type.includes("svg") &&
    !file.type.includes("gif");

  const rawDataUrl = await readFileAsDataUrl(file);
  if (!isCompressibleImage || typeof document === "undefined") {
    return {
      dataUrl: rawDataUrl,
      filename: safeName,
      contentType: file.type || "application/octet-stream",
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h || (w <= maxDimension && h <= maxDimension && file.size <= 300 * 1024)) {
          resolve({
            dataUrl: rawDataUrl,
            filename: safeName,
            contentType: file.type || "image/jpeg",
          });
          return;
        }

        const scale = Math.min(1, maxDimension / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, filename: safeName, contentType: file.type || "image/jpeg" });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedUrl = canvas.toDataURL("image/jpeg", quality);
        const jpgName = safeName.replace(/\.[^/.]+$/, "") + ".jpg";
        resolve({
          dataUrl: compressedUrl,
          filename: jpgName,
          contentType: "image/jpeg",
        });
      } catch {
        resolve({
          dataUrl: rawDataUrl,
          filename: safeName,
          contentType: file.type || "image/jpeg",
        });
      }
    };
    img.onerror = () =>
      resolve({
        dataUrl: rawDataUrl,
        filename: safeName,
        contentType: file.type || "image/jpeg",
      });
    img.src = rawDataUrl;
  });
}

/**
 * Compress images client-side and upload via POST /api/upload (falls back to data URL offline).
 */
export async function uploadFileToServer(file: File): Promise<{
  name: string;
  size: number;
  type: string;
  url: string;
}> {
  const prepared = await compressImageIfNeeded(file);
  const ext = prepared.filename.split(".").pop()?.toUpperCase() || "JPG";

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      name: prepared.filename,
      size: prepared.dataUrl.length,
      type: ext,
      url: prepared.dataUrl,
    };
  }

  try {
    const res = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: prepared.filename,
        base64Data: prepared.dataUrl,
        contentType: prepared.contentType,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Upload failed (${res.status})`);
    }

    const uploaded = await res.json();
    return {
      name: prepared.filename,
      size: file.size,
      type: ext,
      url: uploaded.url || uploaded.fileUrl,
    };
  } catch (err) {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return {
        name: prepared.filename,
        size: prepared.dataUrl.length,
        type: ext,
        url: prepared.dataUrl,
      };
    }
    throw err;
  }
}
