import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface PwaKpiItem {
  id: string;
  title: string;
  value: string | number;
  sub?: string;
  badge?: string;
  variant?: "default" | "success" | "warning" | "danger" | "info";
  icon?: LucideIcon;
  onClick?: () => void;
}

interface PwaKpiGridProps {
  items: PwaKpiItem[];
  columns?: 2 | 3;
}

export function PwaKpiGrid({ items, columns = 2 }: PwaKpiGridProps) {
  return (
    <div
      className={cn(
        "grid gap-2.5",
        columns === 3 ? "grid-cols-3" : "grid-cols-2"
      )}
    >
      {items.map((kpi) => {
        const Icon = kpi.icon;
        const isClickable = !!kpi.onClick;

        const borderStyle =
          kpi.variant === "danger"
            ? "border-rose-400/40 bg-rose-50/20 dark:bg-rose-950/20"
            : kpi.variant === "warning"
            ? "border-amber-400/40 bg-amber-50/20 dark:bg-amber-950/20"
            : kpi.variant === "success"
            ? "border-emerald-400/40 bg-emerald-50/20 dark:bg-emerald-950/20"
            : kpi.variant === "info"
            ? "border-blue-400/40 bg-blue-50/20 dark:bg-blue-950/20"
            : "border-border/80 bg-card";

        const valueColor =
          kpi.variant === "danger"
            ? "text-rose-600 dark:text-rose-400"
            : kpi.variant === "warning"
            ? "text-amber-600 dark:text-amber-400"
            : kpi.variant === "success"
            ? "text-emerald-600 dark:text-emerald-400"
            : kpi.variant === "info"
            ? "text-blue-600 dark:text-blue-400"
            : "text-foreground";

        return (
          <div
            key={kpi.id}
            onClick={kpi.onClick}
            role={isClickable ? "button" : undefined}
            tabIndex={isClickable ? 0 : undefined}
            className={cn(
              "p-3 rounded-xl border transition-all text-left flex flex-col justify-between shadow-2xs",
              borderStyle,
              isClickable && "cursor-pointer active:scale-[0.98] hover:border-primary/40"
            )}
          >
            <div>
              <div className="flex items-center justify-between gap-1 text-muted-foreground mb-1">
                <span className="text-[11px] font-semibold truncate leading-tight">
                  {kpi.title}
                </span>
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0 opacity-70" />}
              </div>

              <div className={cn("text-lg font-black font-mono tracking-tight", valueColor)}>
                {kpi.value}
              </div>
            </div>

            {(kpi.sub || kpi.badge) && (
              <div className="flex items-center justify-between gap-1 mt-1 pt-1 border-t border-border/50 text-[10px]">
                {kpi.sub && (
                  <span className="text-muted-foreground truncate">{kpi.sub}</span>
                )}
                {kpi.badge && (
                  <span
                    className={cn(
                      "font-bold uppercase px-1 py-0.2 rounded-sm text-[9px] shrink-0",
                      kpi.variant === "danger"
                        ? "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300"
                        : kpi.variant === "warning"
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300"
                        : kpi.variant === "success"
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {kpi.badge}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

