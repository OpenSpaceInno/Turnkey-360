import { useState } from "react";
import { useLocation } from "wouter";
import {
  useListNotifications,
  useMarkNotificationRead,
  useClearNotifications,
  useGetCurrentUser,
} from "@workspace/api-client-react";
import { getEffectivePermissions, isRouteAllowedForRole } from "@/lib/role-navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Bell, CheckCheck, ChevronRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";

type Category = "all" | "approvals" | "materials" | "tasks";

function getNotifLink(notif: any): string {
  if (typeof notif.link === "string" && notif.link.trim() && notif.link !== "#") {
    return notif.link;
  }
  const type = String(notif.notificationType || notif.type || "").toLowerCase();
  if (type.includes("ra_bill") || type.includes("invoice") || type.includes("payment_advice")) return "/finance/ar";
  if (type.includes("vendor_invoice")) return "/finance/ap";
  if (type.includes("expense")) return "/finance";
  if (type.includes("purchase_order") || type.includes("rfq") || type.includes("quotation")) return "/procurement/orders";
  if (type.includes("material") || type.includes("stock_transfer")) return "/procurement";
  if (type.includes("task")) return "/tasks";
  if (
    type.includes("dpr") ||
    type.includes("project") ||
    type.includes("issue") ||
    type.includes("punch") ||
    type.includes("ncr") ||
    type.includes("quality") ||
    type.includes("measurement") ||
    type.includes("variation") ||
    type.includes("work_order") ||
    type.includes("retention") ||
    type.includes("client_")
  ) {
    return notif.projectId ? `/projects/${notif.projectId}` : notif.resourceId ? `/projects/${notif.resourceId}` : "/projects";
  }
  return "/";
}

export default function MobileNotificationsPage() {
  const [, navigate] = useLocation();
  const { data: user } = useGetCurrentUser();
  const { data: notifications, isLoading, isError, refetch } = useListNotifications();
  const role = (user?.activeRole as string) || "viewer";
  const permissions = getEffectivePermissions(user);
  const enabledModules = (user as any)?.enabledModules;
  const markRead = useMarkNotificationRead();
  const clearNotifications = useClearNotifications();
  const [activeCategory, setActiveCategory] = useState<Category>("all");
  const [limit, setLimit] = useState(25);

  const list = Array.isArray(notifications) ? notifications : [];
  const unreadCount = list.filter((n) => !n.isRead).length;

  const filtered = list.filter((notif) => {
    if (activeCategory === "all") return true;
    const type = String((notif as any).notificationType || (notif as any).type || "").toLowerCase();
    if (activeCategory === "approvals") return type === "approval" || type.includes("approv");
    if (activeCategory === "materials") return type.includes("material") || type.includes("purchase") || type.includes("stock");
    if (activeCategory === "tasks") return type.includes("task") || type.includes("dpr");
    return true;
  });

  const categories: { key: Category; label: string }[] = [
    { key: "all", label: "All" },
    { key: "approvals", label: "Approvals" },
    { key: "materials", label: "Materials" },
    { key: "tasks", label: "Tasks & DPR" },
  ];

  return (
    <div className="space-y-3.5 pb-6">
      <div className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-black tracking-tight text-foreground">Notifications</h1>
          <p className="text-xs text-muted-foreground">
            {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount > 1 ? "s" : ""}` : "All caught up"}
          </p>
        </div>

        {unreadCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="h-8 rounded-xl text-xs gap-1"
            onClick={() => clearNotifications.mutate(undefined, { onSuccess: () => refetch() })}
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Mark All Read
          </Button>
        )}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
        {categories.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => setActiveCategory(cat.key)}
            className={cn(
              "px-3 py-1.5 rounded-full text-xs font-medium shrink-0 transition-all",
              activeCategory === cat.key
                ? "bg-primary text-primary-foreground font-semibold"
                : "bg-muted/60 text-muted-foreground hover:bg-muted"
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-xs text-muted-foreground">Loading notifications...</div>
      ) : isError ? (
        <div className="p-6 text-center text-xs text-destructive bg-card rounded-2xl border border-destructive/30 space-y-2">
          <p>Unable to load notifications.</p>
          <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-border space-y-2">
          <Bell className="w-7 h-7 mx-auto text-muted-foreground/50" />
          <p>No notifications in this category.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.slice(0, limit).map((notif) => {
            const link = getNotifLink(notif);
            return (
              <Card
                key={notif.id}
                onClick={() => {
                  markRead.mutate({ id: notif.id }, { onSuccess: () => refetch() });
                  if (link && link !== "#") {
                    const target = isRouteAllowedForRole(role, link, permissions, enabledModules) ? link : "/";
                    navigate(target);
                  }
                }}
                className={cn(
                  "rounded-xl border shadow-2xs cursor-pointer transition-all active:scale-[0.99]",
                  notif.isRead ? "bg-card/70 opacity-75 border-border/70" : "bg-card border-primary/30"
                )}
              >
                <CardContent className="p-3.5 flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      {!notif.isRead && <span className="w-2 h-2 rounded-full bg-primary shrink-0" />}
                      <p className="text-xs font-bold text-foreground truncate">{notif.title}</p>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2">{notif.message}</p>
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[10px] text-muted-foreground">
                        {formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true })}
                      </span>
                      {!notif.isRead && (
                        <Badge variant="secondary" className="text-[9px] px-1.5 py-0">
                          New
                        </Badge>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground/60 shrink-0 mt-1" />
                </CardContent>
              </Card>
            );
          })}
          {filtered.length > limit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-9 rounded-xl text-xs"
              onClick={() => setLimit((n) => n + 25)}
            >
              Show More Notifications ({filtered.length - limit} remaining)
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
