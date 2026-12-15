import { Router, Request, Response } from "express";
import { isProjectVisibleToUser } from "../lib/project-visibility";

const router = Router();

type ClientConnection = {
  id: string;
  tenantId: number;
  userId?: number;
  userObj?: any;
  isOrgWide: boolean;
  visibleProjectIds: Set<number> | null;
  res: Response;
};

const clients = new Map<string, ClientConnection>();

/**
 * Dynamically refresh connected SSE clients' visible project sets when a project is created or its team changes.
 */
export function refreshClientsForProject(project: any): void {
  if (!project || !project.id) return;
  const pid = Number(project.id);
  const projTenantId = Number(project.tenantId) || 1;
  for (const client of clients.values()) {
    if (Number(client.tenantId) !== projTenantId || client.isOrgWide) continue;
    if (client.userObj && isProjectVisibleToUser(project, client.userObj)) {
      if (!client.visibleProjectIds) client.visibleProjectIds = new Set();
      client.visibleProjectIds.add(pid);
    }
  }
}

export function broadcastEvent(
  eventType: string,
  data: any,
  filter?: { userId?: number; projectId?: number; tenantId?: number },
) {
  const payload = JSON.stringify({
    type: eventType,
    data,
    timestamp: new Date().toISOString(),
  });
  const targetTenantId = filter?.tenantId ?? data?.tenantId;

  for (const [_, client] of clients.entries()) {
    if (targetTenantId !== undefined && Number(client.tenantId) !== Number(targetTenantId)) {
      continue;
    }
    if (filter?.userId !== undefined && client.userId !== filter.userId) {
      continue;
    }
    if (filter?.projectId !== undefined) {
      if (!client.isOrgWide && !client.visibleProjectIds?.has(Number(filter.projectId))) {
        continue;
      }
    }
    try {
      client.res.write(`event: ${eventType}\n`);
      client.res.write(`data: ${payload}\n\n`);
    } catch {
      // client dropped
    }
  }
}

// GET /api/events (Server-Sent Events connection)
router.get("/events", async (req: Request, res: Response) => {
  let userId: number | undefined = (req as any).user?.id;
  let tenantId: number = Number((req as any).user?.tenantId) || 1;
  let isOrgWide = false;
  let visibleProjectIds: Set<number> | null = new Set<number>();

  let userObj: any = (req as any).user;

  try {
    const { getUserScope } = await import("./projects");
    const scope = await getUserScope(req, ["admin", "sales_manager"]);
    userObj = scope.me ?? userObj;
    userId = scope.me?.id ?? userId;
    tenantId = Number(scope.me?.tenantId) || tenantId;
    isOrgWide = scope.isOrgWide;
    visibleProjectIds = scope.visibleProjectIds as Set<number> | null;
  } catch {
    if (process.env.NODE_ENV === "production") {
      res.status(401).json({ error: "Authentication required" });
      return;
    }
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const clientId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  clients.set(clientId, { id: clientId, tenantId, userId, userObj, isOrgWide, visibleProjectIds, res });

  // Initial handshake
  res.write(`event: connected\n`);
  res.write(`data: ${JSON.stringify({ clientId, timestamp: new Date().toISOString() })}\n\n`);

  // Heartbeat keep-alive every 25s
  const interval = setInterval(() => {
    try {
      res.write(": keep-alive\n\n");
    } catch {
      clearInterval(interval);
    }
  }, 25000);

  req.on("close", () => {
    clearInterval(interval);
    clients.delete(clientId);
  });
});

export default router;
