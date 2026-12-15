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
const allowedOriginsEnv = process.env.CORS_ORIGIN || "*";
const explicitOrigins = allowedOriginsEnv === "*" 
  ? ["*"] 
  : allowedOriginsEnv.split(",").map((o) => o.trim()).filter(Boolean);

const corsOptions: CorsOptions = {
  origin: (origin, callback) => {
    // Allow server-to-server, curl, Postman, mobile apps, or requests without Origin header
    if (!origin) return callback(null, true);

    // If wildcard is set
    if (explicitOrigins.includes("*")) {
      return callback(null, true);
    }

    // Check explicit origins
    if (explicitOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Always allow localhost, 127.0.0.1, private LAN subnets, and Capacitor/Ionic native app schemes
    if (/^(https?|capacitor|ionic):\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }

    // Allow all in non-production
    if (process.env.NODE_ENV !== "production") {
      return callback(null, true);
    }

    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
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

// Apply CORS middleware (handles all methods including OPTIONS preflight)
app.use(cors(corsOptions));

// HTTPS & Security headers middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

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

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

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
