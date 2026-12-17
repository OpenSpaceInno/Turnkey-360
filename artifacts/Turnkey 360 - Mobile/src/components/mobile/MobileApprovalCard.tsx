import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { parseJsonResponseSafely, formatFriendlyErrorMessage, downloadAuthenticated } from "@/lib/authFetch";
import { invalidateWorkflowQueries } from "@/lib/queryInvalidation";
import { ResolvedImage } from "@/components/common/ResolvedImage";
import { RichTextViewer } from "@/components/mobile/RichTextViewer";
import {
  MobileApprovalDetailDialog,
  MobileApprovalItem,
  executeMobileApprovalAction,
} from "@/components/mobile/MobileApprovalDetailDialog";
import {
  FileCheck,
  Check,
  X,
  Package,
  FileText,
  DollarSign,
  AlertCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
} from "lucide-react";

export type { MobileApprovalItem };

interface MobileApprovalCardProps {
  item: MobileApprovalItem;
  onActionComplete?: (projectId?: number | null) => void;
}

export function MobileApprovalCard({ item, onActionComplete }: MobileApprovalCardProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [handled, setHandled] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const handleAction = async (action: "approve" | "reject", customNote?: string) => {
    setLoading(true);
    try {
      await executeMobileApprovalAction(item, action, customNote);
      await invalidateWorkflowQueries(queryClient, item.projectId);
      setHandled(true);
      setRejectModalOpen(false);
      toast({
        title: action === "approve" ? "Approved & Synced" : "Returned / Rejected",
        description: `${item.referenceNumber} has been updated.`,
      });
      onActionComplete?.(item.projectId);
    } catch (err: any) {
      toast({
        title: "Action failed",
        description: formatFriendlyErrorMessage(err, "Could not process approval. Please retry."),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (handled) {
    return null;
  }

  const getTypeIcon = () => {
    switch (item.type) {
      case "material_request":
        return <Package className="w-4 h-4 text-blue-500" />;
      case "purchase_order":
        return <FileCheck className="w-4 h-4 text-purple-500" />;
      case "ra_bill":
        return <FileText className="w-4 h-4 text-emerald-500" />;
      case "dpr":
        return <AlertCircle className="w-4 h-4 text-indigo-500" />;
      case "task_review":
        return <ClipboardCheck className="w-4 h-4 text-cyan-600" />;
      default:
        return <DollarSign className="w-4 h-4 text-amber-500" />;
    }
  };

  const hasExtraContext = Boolean(item.details || (item.photos && item.photos.length > 0));

  return (
    <>
      <Card
        onClick={() => setDetailOpen(true)}
        className="rounded-2xl border-border/80 shadow-xs overflow-hidden bg-card cursor-pointer hover:border-primary/40 transition-colors"
      >
        <CardContent className="p-3.5 sm:p-4">
          {/* Top: Icon + Ref + Type Badge */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-muted flex items-center justify-center shrink-0">
                {getTypeIcon()}
              </div>
              <span className="font-mono text-xs font-semibold text-foreground truncate">
                {item.referenceNumber}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Badge variant="outline" className="text-[10px] uppercase font-normal tracking-wider">
                {item.type.replace(/_/g, " ")}
              </Badge>
              {hasExtraContext && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((v) => !v);
                  }}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60"
                  aria-label="Toggle Approval Preview"
                >
                  {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>

          {/* Title & Details */}
          <div className="mt-2 space-y-1">
            <h4 className="font-bold text-sm text-foreground line-clamp-2">{item.title}</h4>
            <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
              <span className="truncate max-w-[180px]">{item.requesterOrVendor}</span>
              <span className="font-semibold text-foreground shrink-0">{item.amountOrQuantity}</span>
            </div>
            {item.projectName && (
              <p className="text-[11px] text-muted-foreground/80 flex items-center gap-1 truncate pt-0.5">
                <Building2 className="w-3 h-3 text-muted-foreground shrink-0" />
                {item.projectName}
              </p>
            )}
          </div>

          {/* Expandable Preview Context & Photos */}
          {expanded && hasExtraContext && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-3 p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-2"
            >
              {item.details && <RichTextViewer content={item.details} />}
              {item.photos && item.photos.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                  {item.photos.map((p: any, i: number) => {
                    const src = typeof p === "string" ? p : p?.url;
                    if (!src) return null;
                    return (
                      <button
                        key={`${src}-${i}`}
                        type="button"
                        onClick={() => {
                          void downloadAuthenticated(src, { openInTab: true }).catch((err: any) =>
                            toast({
                              variant: "destructive",
                              title: "Unable to open proof",
                              description: err?.message || "Could not load attachment.",
                            })
                          );
                        }}
                        className="shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50"
                      >
                        <ResolvedImage src={src} alt={`Proof ${i + 1}`} className="w-12 h-12 rounded-lg object-cover border" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Action Buttons: Full Details + Approve / Return */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-3 pt-3 border-t border-border/60 flex items-center gap-2"
          >
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setDetailOpen(true)}
              disabled={loading}
              className="rounded-xl h-10 px-3 text-xs font-semibold shrink-0"
              aria-label="Inspect full details"
            >
              <Eye className="w-3.5 h-3.5 mr-1" />
              Details
            </Button>

            {item.type !== "measurement_book" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRejectModalOpen(true)}
                disabled={loading}
                className="flex-1 rounded-xl h-10 text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive border-border active:scale-95 transition-all"
              >
                <X className="w-3.5 h-3.5 mr-1" />
                {item.type === "dpr" || item.type === "ra_bill" || item.type === "task_review" ? "Revise" : "Reject"}
              </Button>
            )}

            <Button
              size="sm"
              onClick={() => void handleAction("approve")}
              disabled={loading}
              className="flex-1 rounded-xl h-10 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs active:scale-95 transition-all"
            >
              <Check className="w-3.5 h-3.5 mr-1 stroke-[3]" />
              {item.type === "task_review" ? "Verify" : "Approve"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <MobileApprovalDetailDialog
        item={item}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onActionComplete={() => {
          setHandled(true);
          onActionComplete?.(item.projectId);
        }}
      />

      <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              {item.type === "dpr" || item.type === "ra_bill" || item.type === "task_review"
                ? `Request Revision (${item.referenceNumber})`
                : `Reject ${item.referenceNumber}`}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Add clear instructions or remarks for the requester before returning.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Reason / correction required..."
            rows={3}
            className="rounded-xl text-sm"
          />
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRejectModalOpen(false)} className="rounded-xl">
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={loading}
              onClick={() => void handleAction("reject", rejectReason)}
              className="rounded-xl font-semibold"
            >
              Confirm Return
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
