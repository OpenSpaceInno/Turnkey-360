import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useListNotifications, useMarkNotificationRead, useClearNotifications } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCheck } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

type Category = "all" | "approvals" | "materials" | "tasks";

function getNotifLink(notif: any): string {
  if (typeof notif.link === "string" && notif.link.trim() && notif.link !== "#") {
    return notif.link;
  }
  const type: string = String(notif.notificationType || notif.type || "").toLowerCase();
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

export default function Notifications() {
  const [, navigate] = useLocation();
  const { data: notifications, isLoading, isError, refetch } = useListNotifications();
  const markRead = useMarkNotificationRead();
  const clearNotifications = useClearNotifications();
  const [activeCategory, setActiveCategory] = useState<Category>("all");

  const handleMarkAllRead = () => {
    clearNotifications.mutate(undefined, { onSuccess: () => refetch() });
  };

  const handleMarkRead = (id: number, link: string) => {
    markRead.mutate({ id }, { onSuccess: () => refetch() });
    if (link !== "#") navigate(link);
  };

  const filteredNotifications = (notifications || []).filter((notif) => {
    if (activeCategory === "all") return true;
    const type: string = (notif as any).notificationType || (notif as any).type || "";
    if (activeCategory === "approvals") return type === "approval" || type.includes("approv");
    if (activeCategory === "materials") return type.includes("material");
    if (activeCategory === "tasks") return type.includes("task") || type.includes("dpr");
    return true;
  });

  if (isLoading) {
    return <div className="p-6">Loading notifications...</div>;
  }

  if (isError) {
    return (
      <div className="p-6 text-center space-y-2 border rounded-lg bg-destructive/5 border-destructive/30 max-w-4xl mx-auto">
        <p className="text-sm font-medium text-destructive">Failed to load notifications.</p>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>Retry</Button>
      </div>
    );
  }

  const categories: { key: Category; label: string }[] = [
    { key: "all", label: "All" },
    { key: "approvals", label: "Approvals" },
    { key: "materials", label: "Materials" },
    { key: "tasks", label: "Tasks" },
  ];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Notifications</h1>
          <p className="text-muted-foreground">Your recent alerts and updates.</p>
        </div>
        <Button variant="outline" size="sm" className="gap-2" onClick={handleMarkAllRead}>
          <CheckCheck className="h-4 w-4" /> Mark all read
        </Button>
      </div>

      {/* Category filter tabs */}
      <div className="flex gap-2 border-b pb-0">
        {categories.map((cat) => (
          <button
            key={cat.key}
            onClick={() => setActiveCategory(cat.key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${
              activeCategory === cat.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredNotifications.map((notif) => {
          const link = getNotifLink(notif);
          return (
            <Card key={notif.id} className={notif.isRead ? "opacity-60" : "border-primary/20 bg-primary/5"}>
              <CardContent className="p-4 flex gap-4 justify-between items-start">
                <div className="space-y-1 flex-1 min-w-0">
                  <p
                    className="text-sm font-medium cursor-pointer hover:underline"
                    onClick={() => handleMarkRead(notif.id, link)}
                  >
                    {notif.title}
                  </p>
                  <p className="text-sm text-muted-foreground">{notif.message}</p>
                  <p className="text-xs text-muted-foreground mt-2">
                    {formatDistanceToNow(new Date(notif.createdAt), { addSuffix: true })}
                  </p>
                </div>
                {!notif.isRead && (
                  <Button variant="ghost" size="sm" onClick={() => handleMarkRead(notif.id, link)}>
                    Mark Read
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
        {!filteredNotifications.length && (
          <div className="text-center p-8 border rounded-md border-dashed text-muted-foreground">
            {activeCategory === "all" ? "You're all caught up! No notifications." : `No ${activeCategory} notifications.`}
          </div>
        )}
      </div>
    </div>
  );
}
