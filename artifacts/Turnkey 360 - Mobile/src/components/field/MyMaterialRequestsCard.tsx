import { useMemo, useState } from "react";
import { useListMaterialRequests } from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { QuickMaterialRequestDialog } from "./QuickMaterialRequestDialog";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import { cn } from "@/lib/utils";
import {
  CheckCircle2,
  Clock,
  Package,
  Plus,
  ShoppingCart,
  Truck,
  XCircle,
} from "lucide-react";

function MrStatusBadge({ status }: { status?: string | null }) {
  const s = String(status || "pending").toLowerCase();
  if (s === "fulfilled") {
    return (
      <Badge
        variant="outline"
        className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800 gap-1"
      >
        <CheckCircle2 className="w-3 h-3" /> Fulfilled
      </Badge>
    );
  }
  if (s === "approved") {
    return (
      <Badge
        variant="outline"
        className="text-[10px] bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-800 gap-1"
      >
        <Truck className="w-3 h-3" /> PM Approved · With PO Office
      </Badge>
    );
  }
  if (s === "rejected") {
    return (
      <Badge
        variant="outline"
        className="text-[10px] bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800 gap-1"
      >
        <XCircle className="w-3 h-3" /> Rejected
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="text-[10px] bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800 gap-1"
    >
      <Clock className="w-3 h-3" /> Pending PM Review
    </Badge>
  );
}

export function MyMaterialRequestsCard({
  projectId,
  compact = false,
  maxItems,
  title,
}: {
  projectId?: number;
  compact?: boolean;
  maxItems?: number;
  title?: string;
}) {
  const { terminology } = useTenantConfig();
  const materialLabel = terminology.materialLabel || "Materials";
  const projectLabel = terminology.projectLabel || "Project";
  const siteLabel = terminology.siteLabel || "Site";
  const resolvedTitle = title || `${materialLabel} Requests & Indents`;
  const [requestOpen, setRequestOpen] = useState(false);
  const { data: mrsRaw = [], isLoading } = useListMaterialRequests();

  const scopedMrs = useMemo(() => {
    const list = Array.isArray(mrsRaw) ? mrsRaw : [];
    return projectId ? list.filter((m: any) => Number(m.projectId) === Number(projectId)) : list;
  }, [mrsRaw, projectId]);

  const visibleItems = typeof maxItems === "number" ? scopedMrs.slice(0, maxItems) : scopedMrs;
  const pendingCount = scopedMrs.filter((m: any) => ["pending", "submitted"].includes(String(m.status || "pending").toLowerCase())).length;
  const withProcurementCount = scopedMrs.filter((m: any) => String(m.status || "").toLowerCase() === "approved").length;

  return (
    <>
      <Card className="border shadow-sm">
        <CardHeader className={cn("pb-3 border-b", compact ? "p-3.5" : "p-4 sm:p-5 pb-3")}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className={cn("flex items-center gap-2", compact ? "text-sm" : "text-base")}>
                <ShoppingCart className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="truncate">{resolvedTitle}</span>
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                {pendingCount} awaiting PM · {withProcurementCount} in procurement
              </CardDescription>
            </div>
            <Button
              size="sm"
              onClick={() => setRequestOpen(true)}
              className="h-8 text-xs font-bold gap-1.5 bg-blue-600 hover:bg-blue-700 text-white shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Raise Indent
            </Button>
          </div>
        </CardHeader>

        <CardContent className={cn("space-y-2.5", compact ? "p-3.5" : "p-4 sm:p-5")}>
          {isLoading ? (
            <p className="text-xs text-muted-foreground py-4 text-center">Loading {materialLabel.toLowerCase()} indents...</p>
          ) : visibleItems.length === 0 ? (
            <div className="rounded-xl border border-dashed p-5 text-center space-y-2 text-xs text-muted-foreground">
              <Package className="w-6 h-6 mx-auto opacity-40" />
              <p>No {materialLabel.toLowerCase()} requests logged for this {siteLabel.toLowerCase()} yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {visibleItems.map((mr: any) => (
                <div
                  key={mr.id}
                  className="rounded-xl border bg-background p-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-foreground truncate">{mr.title}</span>
                      <MrStatusBadge status={mr.status} />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {mr.projectName || `${projectLabel} #${mr.projectId}`} · Qty: {mr.quantity} {mr.unit}
                      {mr.requiredByDate ? ` · Need by ${mr.requiredByDate}` : ""}
                    </p>
                    {mr.status === "rejected" && (mr.rejectionReason || mr.notes) && (
                      <p className="text-[11px] text-rose-600 font-medium">
                        Reason: {mr.rejectionReason || mr.notes}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <QuickMaterialRequestDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        defaultProjectId={projectId}
      />
    </>
  );
}
