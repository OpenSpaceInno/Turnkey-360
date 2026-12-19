import express, { type Express, type Request, type Response, type NextFunction } from "express";
import fs from "node:fs";
import path from "path";
import cors, { type CorsOptions } from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { authenticateUser } from "./lib/auth-middleware";
import { resolveUploadsDir } from "./lib/uploads-dir";
import { mapErrorToHttpResponse } from "./lib/error-handler";

const app: Express = express();

// Trust reverse proxies (Nginx, Traefik, AWS ALB, Cloudflare, etc.) when deploying with HTTPS
app.set("trust proxy", 1);

// Configure CORS for local development and HTTPS production deployment
const isProduction = process.env.NODE_ENV === "production";
const allowedOriginsEnv = (process.env.CORS_ORIGIN || (isProduction ? "" : "*")).trim();
const explicitOrigins = allowedOriginsEnv === "*"
  ? ["*"]
  : allowedOriginsEnv.split(",").map((o) => o.trim()).filter(Boolean);

if (isProduction && (allowedOriginsEnv === "*" || explicitOrigins.includes("*"))) {
  logger.warn("[SECURITY] Wildcard CORS_ORIGIN=* is ignored in production; configure explicit comma-separated origins.");
}

function isSameOriginRequest(origin: string, req: Request): boolean {
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const rawForwardedHost = req.headers["x-forwarded-host"];
    const forwardedHost = (Array.isArray(rawForwardedHost) ? rawForwardedHost[0] : rawForwardedHost)
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const hostHeader = (req.headers.host || "").split(",")[0]?.trim().toLowerCase();
    return Boolean(originHost && (originHost === forwardedHost || originHost === hostHeader));
  } catch {
    return false;
  }
}

const corsOptionsDelegate = (req: Request, callback: (err: Error | null, options?: CorsOptions) => void) => {
  const origin = req.headers.origin;
  const baseOptions: CorsOptions = {
    origin: false,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Requested-With",
      "X-User-Id",
      "Accept",
      "Origin",
      "X-Custom-Header",
      "X-Forwarded-Proto",
      "Cache-Control",
      "X-ERP-API-Key",
    ],
    exposedHeaders: ["Content-Range", "X-Content-Range"],
    optionsSuccessStatus: 204,
    maxAge: 86400, // Cache preflight requests for 24 hours
  };

  // Allow server-to-server, curl, native mobile HTTP, or requests without Origin header
  if (!origin) {
    return callback(null, { ...baseOptions, origin: true });
  }

  // Always allow same-origin requests (e.g. SPA behind Nginx reverse proxy calling /api/* on the same host)
  if (isSameOriginRequest(origin, req)) {
    return callback(null, { ...baseOptions, origin: true });
  }

  // Wildcard is allowed only outside production
  if (!isProduction && explicitOrigins.includes("*")) {
    return callback(null, { ...baseOptions, origin: true });
  }

  // Check explicit origins configured via CORS_ORIGIN
  if (!explicitOrigins.includes("*") && explicitOrigins.includes(origin)) {
    return callback(null, { ...baseOptions, origin: true });
  }

  // Always allow Capacitor / Ionic mobile WebView origins
  if (/^(capacitor|ionic):\/\/localhost(:\d+)?$/.test(origin)) {
    return callback(null, { ...baseOptions, origin: true });
  }

  // Allow localhost / LAN subnets only in non-production
  if (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin)) {
    return callback(null, { ...baseOptions, origin: true });
  }

  // Allow all in non-production
  if (!isProduction) {
    return callback(null, { ...baseOptions, origin: true });
  }

  const corsErr = new Error(`Origin ${origin} not allowed by CORS`) as Error & { statusCode?: number };
  corsErr.statusCode = 403;
  return callback(corsErr);
};

// Apply CORS middleware (handles all methods including OPTIONS preflight)
app.use(cors(corsOptionsDelegate));

// HTTPS & Security headers middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  const connectSrc = isProduction
    ? "'self' https: wss:"
    : "'self' https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*";
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src ${connectSrc}; object-src 'none'; frame-ancestors 'self'; base-uri 'self'`,
  );

  // HSTS when serving over HTTPS or behind an HTTPS proxy
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  }

  next();
});

app.use(cookieParser());

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use("/api/upload", express.json({ limit: "25mb" }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

// Serve uploaded files safely (authenticated in production, safe headers to prevent XSS)
const INLINE_SAFE_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf"]);
const uploadsMiddleware = express.static(resolveUploadsDir(), {
  setHeaders: (res, filePath) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    const ext = path.extname(filePath).toLowerCase();
    if (!INLINE_SAFE_EXT.has(ext)) {
      res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath)}"`);
    }
  },
});
const tenantUploadScopeGuard = (req: Request, res: Response, next: NextFunction): void => {
  const match = req.path.match(/^\/tenants\/(\d+)\//);
  if (match) {
    const requestedTenantId = Number(match[1]);
    if (req.user && !req.user.isSuperAdmin && Number(req.user.tenantId) !== requestedTenantId) {
      res.status(403).json({ error: "Cross-tenant file access denied" });
      return;
    }
  }
  next();
};
if (process.env.NODE_ENV === "production") {
  app.use("/uploads", authenticateUser, tenantUploadScopeGuard);
  app.use("/api/uploads", authenticateUser, tenantUploadScopeGuard);
} else {
  app.use("/uploads/tenants/:tenantId", authenticateUser, tenantUploadScopeGuard);
  app.use("/api/uploads/tenants/:tenantId", authenticateUser, tenantUploadScopeGuard);
}
app.use("/uploads", uploadsMiddleware);
app.use("/api/uploads", uploadsMiddleware);

// Resolve user authentication for all API requests
app.use("/api", authenticateUser);

// Mount API router
app.use("/api", router);

// Centralized 404 handler for unknown API routes
app.use("/api", (req: Request, res: Response) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    statusCode: 404,
  });
});

// Serve built frontend bundle (SPA + PWA assets) in production
if (process.env.NODE_ENV === "production") {
  const frontendDistCandidates = [
    process.env.FRONTEND_DIST_DIR ? path.resolve(process.env.FRONTEND_DIST_DIR) : "",
    path.resolve(import.meta.dirname, "../../Turnkey 360 - Mobile/dist/public"),
    path.resolve(process.cwd(), "artifacts/Turnkey 360 - Mobile/dist/public"),
    path.resolve(process.cwd(), "../Turnkey 360 - Mobile/dist/public"),
  ].filter(Boolean);

  const frontendDist = frontendDistCandidates.find((dir) =>
    fs.existsSync(path.join(dir, "index.html")),
  );

  if (frontendDist) {
    app.use(
      express.static(frontendDist, {
        maxAge: "30d",
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === "index.html" || base === "sw.js" || base === "manifest.webmanifest") {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
        },
      }),
    );

    app.get(/^(?!\/api(?:\/|$)|\/uploads(?:\/|$)).*/, (_req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }
}

function redactBody(body: unknown): unknown {
  if (!body || typeof body !== "object") return body;
  if (Array.isArray(body)) return body.map(redactBody);
  const redacted: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (/password|token|secret|auth/i.test(k)) {
      redacted[k] = "[REDACTED]";
    } else if (v && typeof v === "object") {
      redacted[k] = redactBody(v);
    } else {
      redacted[k] = v;
    }
  }
  return redacted;
}

// Centralized Express JSON error handler (avoids default HTML or raw SQL error leaks)
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  const mapped = mapErrorToHttpResponse(err);

  logger.error(
    {
      err,
      statusCode: mapped.statusCode,
      method: req.method,
      url: req.originalUrl,
      body: redactBody(req.body),
    },
    "Unhandled exception caught by centralized error handler",
  );

  if (res.headersSent) return;

  res.status(mapped.statusCode).json({
    error: mapped.message,
    statusCode: mapped.statusCode,
    path: req.originalUrl,
    timestamp: new Date().toISOString(),
  });
});

export default app;
