import { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sparkles, ArrowRight, ShieldAlert, AlertTriangle, Info, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PwaInsight {
  id: string;
  title: string;
  category:
    | "Schedule"
    | "Progress"
    | "Workforce"
    | "Material"
    | "Procurement"
    | "Cost"
    | "Quality"
    | "Safety"
    | "Approval"
    | "Documentation";
  severity: "critical" | "warning" | "info" | "success";
  what: string;
  why: string;
  actionText: string;
  actionIcon?: ReactNode;
  dataSource?: string;
  onExecuteAction: () => void;
}

interface PwaInsightEngineProps {
  insights: PwaInsight[];
}

export function PwaInsightEngine({ insights }: PwaInsightEngineProps) {
  if (!insights || insights.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          Attention Needed ({insights.length})
        </h4>
      </div>

      <div className="space-y-2">
        {insights.slice(0, 3).map((insight) => {
          const isCritical = insight.severity === "critical";
          const isWarning = insight.severity === "warning";
          const isSuccess = insight.severity === "success";

          const borderBg = isCritical
            ? "border-rose-400/40 bg-rose-50/30 dark:bg-rose-950/20"
            : isWarning
            ? "border-amber-400/40 bg-amber-50/30 dark:bg-amber-950/20"
            : isSuccess
            ? "border-emerald-400/40 bg-emerald-50/30 dark:bg-emerald-950/20"
            : "border-blue-400/40 bg-blue-50/30 dark:bg-blue-950/20";

          const headerIcon = isCritical ? (
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
          ) : isWarning ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : isSuccess ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
          );

          return (
            <div
              key={insight.id}
              className={cn("p-3.5 rounded-xl border transition-all shadow-2xs space-y-2.5", borderBg)}
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5">{headerIcon}</div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-xs text-foreground">
                      {insight.title}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[9px] uppercase px-1.5 py-0 font-bold",
                        isCritical
                          ? "bg-rose-100 text-rose-700 border-rose-300"
                          : isWarning
                          ? "bg-amber-100 text-amber-700 border-amber-300"
                          : "bg-blue-100 text-blue-700 border-blue-300"
                      )}
                    >
                      {insight.category}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {insight.what}
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  size="sm"
                  onClick={insight.onExecuteAction}
                  className={cn(
                    "h-9 text-xs font-bold px-4 rounded-xl gap-1.5 shadow-xs cursor-pointer",
                    isCritical
                      ? "bg-rose-600 hover:bg-rose-700 text-white"
                      : isWarning
                      ? "bg-amber-600 hover:bg-amber-700 text-white"
                      : "bg-primary text-primary-foreground"
                  )}
                >
                  {insight.actionIcon}
                  <span>{insight.actionText}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

