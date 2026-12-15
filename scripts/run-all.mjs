import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Load .env if present
const envFiles = [
  path.resolve(rootDir, ".env"),
  path.resolve(rootDir, "..", ".env"),
  path.resolve(rootDir, "artifacts/api-server", ".env"),
];
for (const envFile of envFiles) {
  if (fs.existsSync(envFile)) {
    try {
      const lines = fs.readFileSync(envFile, "utf-8").split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        if (eqIdx === -1) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch {}
  }
}

console.log("🚀 Starting Turnkey 360° Application (Local Only)...");
console.log("   - API Server on http://localhost:3000");
console.log("   - Web UI on http://localhost:5173");

const isWin = process.platform === "win32";
const pnpmCmd = isWin ? "pnpm.cmd" : "pnpm";

const apiServer = spawn(pnpmCmd, ["run", "dev"], {
  cwd: path.resolve(rootDir, "artifacts/api-server"),
  stdio: "inherit",
  shell: isWin,
  env: { ...process.env, PORT: "3000", NODE_ENV: "development" },
});

const viteServer = spawn(pnpmCmd, ["run", "dev"], {
  cwd: path.resolve(rootDir, "artifacts/Turnkey 360 - Mobile"),
  stdio: "inherit",
  shell: isWin,
  env: { ...process.env, PORT: "5173", BASE_PATH: "/" },
});

function cleanup() {
  console.log("\nShutting down local servers...");
  apiServer.kill();
  viteServer.kill();
  process.exit();
}

process.on("SIGINT", cleanup);
process.on("SIGTERM", cleanup);

apiServer.on("error", (err) => {
  console.error("API Server process error:", err);
});

viteServer.on("error", (err) => {
  console.error("Vite Server process error:", err);
});
