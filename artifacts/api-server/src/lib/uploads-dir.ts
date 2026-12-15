import fs from "node:fs";
import path from "node:path";

/**
 * Resolve the persistent uploads directory deterministically across dev and bundled prod runs.
 */
export function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR) {
    const customDir = path.resolve(process.env.UPLOADS_DIR);
    if (!fs.existsSync(customDir)) fs.mkdirSync(customDir, { recursive: true });
    return customDir;
  }

  // __dirname in esbuild banner points to artifacts/api-server/dist (prod/dev bundle)
  // or artifacts/api-server/src/lib in unbundled tsx. Walk up to artifacts/api-server if found.
  const candidates = [
    path.resolve(import.meta.dirname, "../uploads"),
    path.resolve(import.meta.dirname, "../../uploads"),
    path.resolve(process.cwd(), "artifacts/api-server/uploads"),
    path.resolve(process.cwd(), "uploads"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const anchor = candidates.find((c) => fs.existsSync(path.dirname(c))) || candidates[candidates.length - 1]!;
  if (!fs.existsSync(anchor)) {
    fs.mkdirSync(anchor, { recursive: true });
  }
  return anchor;
}
