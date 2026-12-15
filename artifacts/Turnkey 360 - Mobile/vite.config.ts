import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

function sanitizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/[?#].*$/, "").replace(/\/+$/, "") || null;
  }
}

function collectNativeApiCandidates(): string[] {
  const urls: string[] = [];
  const pushUnique = (candidate: string | null | undefined) => {
    if (!candidate) return;
    if (!urls.includes(candidate)) urls.push(candidate);
  };

  if (process.env.VITE_API_URL) {
    pushUnique(sanitizeOrigin(process.env.VITE_API_URL));
  }

  // Include active LAN IPv4 addresses on API port 3000 & Vite proxy port 5173
  try {
    const nets = os.networkInterfaces();
    for (const entries of Object.values(nets)) {
      for (const info of entries || []) {
        if (info.family === "IPv4" && !info.internal && info.address) {
          pushUnique(`http://${info.address}:3000`);
          pushUnique(`http://${info.address}:5173`);
        }
      }
    }
  } catch {
    // ignore network enumeration failures
  }

  // USB ADB reverse bridge fallback (adb reverse tcp:3000 tcp:3000) & Android Emulator bridge
  pushUnique("http://127.0.0.1:3000");
  pushUnique("http://10.0.2.2:3000");
  return urls;
}

const nativeApiCandidates = collectNativeApiCandidates();

const rawPort = process.env.PORT || "5173";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH || "/";

export default defineConfig({
  base: basePath,
  define: {
    __TURNKEY_NATIVE_API_CANDIDATES__: JSON.stringify(nativeApiCandidates),
  },
  plugins: [
    react(),
    tailwindcss(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          runtimeErrorOverlay(),
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer({
              root: path.resolve(import.meta.dirname, ".."),
            }),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    target: ["es2019", "chrome79"],
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
    },
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
      "/uploads": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
});
