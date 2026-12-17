import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { getConfiguredApiBaseUrl, resolveApiUrl } from "@/lib/authFetch";

export function useRealtimeEvents() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (Capacitor.isNativePlatform() && !getConfiguredApiBaseUrl()) return;

    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const invalidateProjectReviews = () => {
      queryClient.invalidateQueries({
        predicate: (q) =>
          typeof q.queryKey[0] === "string" &&
          (String(q.queryKey[0]).startsWith("/api/projects") || String(q.queryKey[0]) === "projects"),
      });
    };

    const invalidatePerformance = () => {
      queryClient.invalidateQueries({ queryKey: ["/api/performance/realtime"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/summary"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/activity"] });
      queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
      invalidateProjectReviews();
    };

    const hasActiveSession = () => {
      try {
        if (window.location.pathname.includes("/login")) return false;
        return Boolean(
          localStorage.getItem("kanak_auth_token") || localStorage.getItem("kanak_current_user_id")
        );
      } catch {
        return false;
      }
    };

    const connect = () => {
      if (disposed) return;
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      if (!hasActiveSession()) return;
      if (Capacitor.isNativePlatform() && !getConfiguredApiBaseUrl()) return;

      let url = resolveApiUrl("/api/events");
      try {
        const uid = localStorage.getItem("kanak_current_user_id");
        if (uid) url += `?userId=${encodeURIComponent(uid)}`;
      } catch {}

      const es = new EventSource(url, { withCredentials: true });
      eventSourceRef.current = es;

      const parsePayload = (e: MessageEvent) => {
        try {
          return JSON.parse(e.data);
        } catch {
          return {};
        }
      };

      const toastIfTitled = (payload: any, variant: "default" | "destructive" = "default") => {
        if (payload?.data?.title && payload?.data?.message) {
          toast({
            title: payload.data.title,
            description: payload.data.message,
            variant,
          });
        }
      };

      // Snags & drawing pins
      es.addEventListener("punch_pin_created", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["drawing_pins"] });
        queryClient.invalidateQueries({ queryKey: ["punch_list"] });
        queryClient.invalidateQueries({ queryKey: ["/api/punch-list-items"] });
        invalidatePerformance();
        toast({
          title: "New Snag Pin Dropped",
          description: payload.data?.punch?.title || "A snag pin was placed on the floor plan.",
        });
      });

      es.addEventListener("punch_pin_moved", () => {
        queryClient.invalidateQueries({ queryKey: ["drawing_pins"] });
      });

      es.addEventListener("punch_pin_deleted", () => {
        queryClient.invalidateQueries({ queryKey: ["drawing_pins"] });
        queryClient.invalidateQueries({ queryKey: ["/api/punch-list-items"] });
        invalidatePerformance();
      });

      es.addEventListener("punch_item_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["punch_list"] });
        queryClient.invalidateQueries({ queryKey: ["/api/punch-list-items"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      // Quality & Safety
      es.addEventListener("quality_checklist_created", () => {
        queryClient.invalidateQueries({ queryKey: ["quality_checklists"] });
        queryClient.invalidateQueries({ queryKey: ["quality_hold_points"] });
        invalidatePerformance();
      });

      es.addEventListener("quality_checklist_inspected", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["quality_checklists"] });
        queryClient.invalidateQueries({ queryKey: ["quality_hold_points"] });
        invalidatePerformance();
        toast({
          title: `ITP Inspection: ${payload.data?.status?.toUpperCase() || "UPDATED"}`,
          description: payload.data?.title,
          variant: payload.data?.status === "failed" ? "destructive" : "default",
        });
      });

      es.addEventListener("ncr_raised", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["quality_ncrs"] });
        invalidatePerformance();
        toast({
          title: `New NCR Raised: ${payload.data?.ncrNumber || ""}`,
          description: `${payload.data?.title || "Quality issue"} (${payload.data?.trade || "Site"})`,
          variant: "destructive",
        });
      });

      es.addEventListener("ncr_status_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["quality_ncrs"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("safety_briefing_conducted", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["safety_briefings"] });
        invalidatePerformance();
        toast({
          title: "Toolbox Talk (TBT) Logged",
          description: `${payload.data?.topic || "Safety briefing"} • ${payload.data?.attendeeCount || 0} attendees`,
        });
      });

      // Client Portal
      for (const evt of [
        "client_material_submitted",
        "client_material_actioned",
        "client_rfi_submitted",
        "client_rfi_responded",
        "client_defect_logged",
        "client_defect_actioned",
        "vo_client_actioned",
      ]) {
        es.addEventListener(evt, (e: MessageEvent) => {
          const payload = parsePayload(e);
          queryClient.invalidateQueries({
            predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("client-portal"),
          });
          queryClient.invalidateQueries({ queryKey: ["variation-orders"] });
          invalidatePerformance();
          toastIfTitled(payload);
        });
      }

      // Workers & Equipment
      es.addEventListener("worker_registered", () => {
        queryClient.invalidateQueries({ queryKey: ["workers"] });
        queryClient.invalidateQueries({ queryKey: ["workers-directory"] });
      });
      es.addEventListener("muster_roll_updated", () => {
        queryClient.invalidateQueries({ queryKey: ["workers"] });
        queryClient.invalidateQueries({ queryKey: ["workers-directory"] });
        queryClient.invalidateQueries({ queryKey: ["worker_attendance"] });
        queryClient.invalidateQueries({ queryKey: ["worker-attendance"] });
        queryClient.invalidateQueries({ queryKey: ["monthly-muster"] });
        invalidatePerformance();
      });
      for (const evt of ["equipment_registered", "equipment_updated", "equipment_log_added"]) {
        es.addEventListener(evt, () => {
          queryClient.invalidateQueries({ queryKey: ["equipment"] });
          queryClient.invalidateQueries({ queryKey: ["project-equipment"] });
          queryClient.invalidateQueries({ queryKey: ["equipment-cost-summary"] });
          invalidatePerformance();
        });
      }

      // Cross-Role Approvals & Operational Workflows
      es.addEventListener("dpr_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
        queryClient.invalidateQueries({ queryKey: ["dpr_list"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dpr/today"] });
        queryClient.invalidateQueries({ queryKey: ["dpr_today"] });
        queryClient.invalidateQueries({ queryKey: ["/api/dpr/pending-approvals"] });
        queryClient.invalidateQueries({ queryKey: ["communications"] });
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/communications"),
        });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.status === "revision_requested" ? "destructive" : "default");
      });

      es.addEventListener("mr_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
        queryClient.invalidateQueries({ queryKey: ["/api/material-requests"] });
        queryClient.invalidateQueries({ queryKey: ["/api/procurement/requests"] });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.status === "rejected" ? "destructive" : "default");
      });

      es.addEventListener("material_request_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
        queryClient.invalidateQueries({ queryKey: ["/api/material-requests"] });
        queryClient.invalidateQueries({ queryKey: ["/api/procurement/requests"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("po_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["/api/purchase-orders"] });
        queryClient.invalidateQueries({ queryKey: ["/api/procurement/stock-matrix"] });
        queryClient.invalidateQueries({ queryKey: ["/api/materials"] });
        queryClient.invalidateQueries({ queryKey: ["store_overview"] });
        queryClient.invalidateQueries({ queryKey: ["store-overview"] });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.inspectionStatus === "failed" ? "destructive" : "default");
      });

      es.addEventListener("stock_transfer_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["/api/stock-transfers"] });
        queryClient.invalidateQueries({ queryKey: ["/api/procurement/stock-matrix"] });
        queryClient.invalidateQueries({ queryKey: ["/api/materials"] });
        queryClient.invalidateQueries({ queryKey: ["store_overview"] });
        queryClient.invalidateQueries({ queryKey: ["store-overview"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("expense_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
        queryClient.invalidateQueries({ queryKey: ["/api/expenses"] });
        queryClient.invalidateQueries({ queryKey: ["my_site_expenses"] });
        queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.status === "rejected" ? "destructive" : "default");
      });

      es.addEventListener("ra_bill_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
        queryClient.invalidateQueries({ queryKey: ["/api/ra-bills"] });
        queryClient.invalidateQueries({ queryKey: ["ra-bills-for-ipc"] });
        queryClient.invalidateQueries({ queryKey: ["measurement-books"] });
        queryClient.invalidateQueries({ queryKey: ["commercial_ipc"] });
        queryClient.invalidateQueries({ queryKey: ["commercial-ipc"] });
        queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.status === "revision_requested" ? "destructive" : "default");
      });

      es.addEventListener("invoice_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["/api/invoices"] });
        queryClient.invalidateQueries({ queryKey: ["/api/ra-bills"] });
        queryClient.invalidateQueries({ queryKey: ["ra-bills-for-ipc"] });
        queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("vendor_invoice_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["/api/vendor-invoices"] });
        queryClient.invalidateQueries({ queryKey: ["/api/finance/overview"] });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.status === "discrepancy" ? "destructive" : "default");
      });

      es.addEventListener("mb_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["measurement-books"] });
        queryClient.invalidateQueries({ queryKey: ["subcontractor-portal"] });
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("vo_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["variation-orders"] });
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/projects"),
        });
        invalidatePerformance();
        toastIfTitled(payload, payload?.data?.status === "rejected" ? "destructive" : "default");
      });

      es.addEventListener("work_order_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["commercial_work_orders"] });
        queryClient.invalidateQueries({ queryKey: ["commercial-work-orders"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("retention_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["commercial_retention"] });
        queryClient.invalidateQueries({ queryKey: ["commercial-retention"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("task_updated", () => {
        queryClient.invalidateQueries({ queryKey: ["tasks"] });
        queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/tasks"),
        });
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/projects"),
        });
        invalidatePerformance();
      });

      es.addEventListener("supervisor_log_added", () => {
        queryClient.invalidateQueries({ queryKey: ["supervisor_summary"] });
        queryClient.invalidateQueries({ queryKey: ["supervisor-summary"] });
        invalidatePerformance();
      });

      es.addEventListener("project_created", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/projects"),
        });
        queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("rfq_updated", () => {
        queryClient.invalidateQueries({ queryKey: ["/api/rfqs"] });
        queryClient.invalidateQueries({ queryKey: ["approvals_summary"] });
      });

      es.addEventListener("communication_added", () => {
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/communications"),
        });
      });

      es.addEventListener("meeting_scheduled", () => {
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/meetings"),
        });
      });

      es.addEventListener("notification_created", () => {
        queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      });

      es.addEventListener("project_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("budget_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("workshop_updated", (e: MessageEvent) => {
        const payload = parsePayload(e);
        queryClient.invalidateQueries({ queryKey: ["/api/workshop/orders"] });
        invalidatePerformance();
        toastIfTitled(payload);
      });

      es.addEventListener("document_updated", () => {
        queryClient.invalidateQueries({ queryKey: ["/api/documents"] });
        queryClient.invalidateQueries({
          predicate: (q) => typeof q.queryKey[0] === "string" && String(q.queryKey[0]).startsWith("/api/documents"),
        });
        invalidatePerformance();
      });

      es.addEventListener("attendance_marked", () => {
        queryClient.invalidateQueries({ queryKey: ["attendance_team"] });
        queryClient.invalidateQueries({ queryKey: ["/api/attendance/today"] });
        invalidatePerformance();
      });

      es.addEventListener("performance_updated", () => {
        invalidatePerformance();
      });

      es.onerror = () => {
        es.close();
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 5000);
        }
      };
    };

    const handleAuthOrRoleChange = () => {
      connect();
    };

    connect();
    window.addEventListener("kanak_auth_changed", handleAuthOrRoleChange);
    window.addEventListener("storage", handleAuthOrRoleChange);

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener("kanak_auth_changed", handleAuthOrRoleChange);
      window.removeEventListener("storage", handleAuthOrRoleChange);
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
      }
    };
  }, [queryClient, toast]);
}
