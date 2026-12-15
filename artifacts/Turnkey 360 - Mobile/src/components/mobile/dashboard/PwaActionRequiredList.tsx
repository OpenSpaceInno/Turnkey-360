import { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertCircle, Clock, ChevronRight, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PwaActionItem {
  id: string | number;
  title: string;
  category?: string;
  description?: string;
  urgency: "critical" | "warning" | "info";
  timeAgo?: string;
  actionLabel?: string;
  actionIcon?: ReactNode;
  disabled?: boolean;
  onAction?: () => void;
}

interface PwaActionRequiredListProps {
  title?: string;
  items: PwaActionItem[];
  emptyMessage?: string;
}

export function PwaActionRequiredList({
  title = "Action Required",
  items,
  emptyMessage = "No outstanding actions required today. Everything is on schedule.",
}: PwaActionRequiredListProps) {
  if (!items || items.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-border bg-card/50 text-center">
        <CheckCircle2 className="w-5 h-5 text-emerald-500 mx-auto mb-1 opacity-70" />
        <p className="text-xs font-semibold text-foreground">All Clear</p>
        <p className="text-[11px] text-muted-foreground mt-0.5">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
          {title} ({items.length})
        </h4>
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const isCritical = item.urgency === "critical";
          const isWarning = item.urgency === "warning";

          return (
            <div
              key={item.id}
              className={cn(
                "p-3 rounded-xl border bg-card transition-all shadow-2xs space-y-2",
                isCritical
                  ? "border-rose-300 dark:border-rose-900/60 bg-rose-50/20 dark:bg-rose-950/20"
                  : isWarning
                  ? "border-amber-300 dark:border-amber-900/60 bg-amber-50/20 dark:bg-amber-950/20"
                  : "border-border/80"
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[9px] uppercase font-bold px-1.5 py-0",
                        isCritical
                          ? "bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-900/50 dark:text-rose-300"
                          : isWarning
                          ? "bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-900/50 dark:text-amber-300"
                          : "bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/50 dark:text-blue-300"
                      )}
                    >
                      {item.urgency}
                    </Badge>

                    {item.category && (
                      <span className="text-[10px] text-muted-foreground font-medium">
                        • {item.category}
                      </span>
                    )}

                    {item.timeAgo && (
                      <span className="text-[10px] text-muted-foreground/70 font-mono flex items-center gap-0.5">
                        <Clock className="w-2.5 h-2.5" />
                        {item.timeAgo}
                      </span>
                    )}
                  </div>

                  <h5 className="font-bold text-xs text-foreground mt-1 leading-snug">
                    {item.title}
                  </h5>

                  {item.description && (
                    <p className="text-[11px] text-muted-foreground mt-0.5 leading-tight">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>

              {item.actionLabel && item.onAction && (
                <div className="pt-1.5 border-t border-border/50 flex justify-end">
                  <Button
                    size="sm"
                    disabled={item.disabled}
                    onClick={item.onAction}
                    className={cn(
                      "h-7 text-xs font-semibold px-3 rounded-lg gap-1 shadow-2xs",
                      isCritical
                        ? "bg-rose-600 hover:bg-rose-700 text-white"
                        : isWarning
                        ? "bg-amber-600 hover:bg-amber-700 text-white"
                        : "bg-primary text-primary-foreground"
                    )}
                  >
                    {item.actionIcon}
                    <span>{item.actionLabel}</span>
                    <ChevronRight className="w-3 h-3" />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

