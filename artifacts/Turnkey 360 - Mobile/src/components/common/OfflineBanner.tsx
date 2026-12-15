import { useState } from "react";
import { WifiOff, X } from "lucide-react";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function OfflineBanner() {
  const { isOnline, pendingDraftsCount } = useOfflineSync();
  const [dismissed, setDismissed] = useState(false);

  // Never render on dashboard or any page while online
  if (isOnline || dismissed) {
    return null;
  }

  return (
    <aside
      aria-label="Network and synchronization status"
      className="sticky top-0 z-50 w-full px-3 py-1.5 transition-all duration-300"
    >
      <div className="max-w-2xl mx-auto rounded-xl px-3 py-1.5 flex items-center justify-between text-xs font-medium shadow-md backdrop-blur-md border bg-amber-950/95 text-amber-200 border-amber-700/80">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
          </span>
          <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span className="truncate font-semibold">
            Offline Mode {pendingDraftsCount > 0 ? `— ${pendingDraftsCount} item${pendingDraftsCount > 1 ? "s" : ""} cached locally` : "— Local mode active"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {pendingDraftsCount > 0 && (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-white/20 bg-white/10 text-white font-mono">
              {pendingDraftsCount} Queued
            </Badge>
          )}
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss offline banner"
            className="h-6 w-6 text-amber-200/80 hover:text-white hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    </aside>
  );
}

