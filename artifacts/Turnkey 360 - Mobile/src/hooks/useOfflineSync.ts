import { useState, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "./use-toast";
import {
  getQueuedRequests,
  drainOfflineQueue,
  removeQueuedRequest,
  clearQueue,
  QUEUE_CHANGE_EVENT,
  type QueuedRequest,
} from "@/lib/offlineQueue";

export interface OfflineStatus {
  isOnline: boolean;
  pendingDraftsCount: number;
  queuedItems: QueuedRequest[];
  lastOnlineAt: Date | null;
  syncNow: () => Promise<void>;
  discardItem: (id: number) => Promise<void>;
  clearAllPending: () => Promise<void>;
  isSyncing: boolean;
}

export function useOfflineSync(): OfflineStatus {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [lastOnlineAt, setLastOnlineAt] = useState<Date | null>(new Date());
  const [pendingDraftsCount, setPendingDraftsCount] = useState<number>(0);
  const [queuedItems, setQueuedItems] = useState<QueuedRequest[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const refreshCounts = useCallback(async () => {
    let dbCount = 0;
    let items: QueuedRequest[] = [];
    try {
      items = await getQueuedRequests();
      dbCount = items.length;
    } catch {
      // ignore
    }

    setPendingDraftsCount(dbCount);
    setQueuedItems(items);
    return dbCount;
  }, []);

  const syncNow = useCallback(async () => {
    if (isSyncing) return;
    setIsSyncing(true);

    try {
      const { success, failed, discarded, discardedLabels } = await drainOfflineQueue();
      await queryClient.refetchQueries();
      await refreshCounts();

      if (success > 0) {
        toast({
          title: "Offline Sync Complete",
          description: `Successfully synchronized ${success} pending field record(s).`,
        });
      } else if (discarded > 0) {
        toast({
          title: "Stale Field Draft Cleared",
          description: discardedLabels[0] || `${discarded} rejected draft(s) could not be applied and were removed.`,
          variant: "destructive",
        });
      } else if (failed > 0) {
        toast({
          title: "Sync Pending",
          description: `${failed} item(s) could not be synced yet. Open Pending Sync to retry or discard.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Up to Date",
          description: "All project dashboards and field records are synchronized.",
        });
      }
    } catch {
      toast({
        title: "Sync Failed",
        description: "Unable to reach server. Please check your connection.",
        variant: "destructive",
      });
    } finally {
      setIsSyncing(false);
    }
  }, [isSyncing, queryClient, refreshCounts, toast]);

  const discardItem = useCallback(async (id: number) => {
    await removeQueuedRequest(id);
    await refreshCounts();
    toast({
      title: "Cached Draft Discarded",
      description: "Removed queued field action from local storage.",
    });
  }, [refreshCounts, toast]);

  const clearAllPending = useCallback(async () => {
    await clearQueue();
    await refreshCounts();
    toast({
      title: "Offline Queue Cleared",
      description: "All locally cached pending actions were discarded.",
    });
  }, [refreshCounts, toast]);

  useEffect(() => {
    let active = true;

    const tryAutoDrain = async () => {
      const count = await refreshCounts();
      if (!active || count === 0) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const { success, discarded } = await drainOfflineQueue();
        if (active && (success > 0 || discarded > 0)) {
          await queryClient.invalidateQueries();
          await refreshCounts();
        }
      } catch {
        // ignore startup background sync failures
      }
    };

    void tryAutoDrain();

    const handleOnline = async () => {
      setIsOnline(true);
      setLastOnlineAt(new Date());

      toast({
        title: "Connection Restored",
        description: "Back online. Automatically uploading queued site actions...",
      });

      try {
        const { success, discarded, discardedLabels } = await drainOfflineQueue();
        if (success > 0) {
          toast({
            title: "Field Records Synced",
            description: `${success} cached action(s) uploaded to project server.`,
          });
        } else if (discarded > 0) {
          toast({
            title: "Outdated Draft Removed",
            description: discardedLabels[0] || `${discarded} stale queued item(s) could not be replayed.`,
            variant: "destructive",
          });
        }
      } catch {
        // ignore
      }

      queryClient.invalidateQueries();
      void refreshCounts();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast({
        title: "Offline Mode Active",
        description: "Network disconnected. Field entries and measurements will be safely cached locally.",
        variant: "destructive",
      });
      void refreshCounts();
    };

    const handleQueueChange = () => {
      void refreshCounts();
    };

    const handleAuthChanged = () => {
      void tryAutoDrain();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(QUEUE_CHANGE_EVENT, handleQueueChange);
    window.addEventListener("kanak_auth_changed", handleAuthChanged);

    const interval = setInterval(() => {
      void refreshCounts();
    }, 5000);

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(QUEUE_CHANGE_EVENT, handleQueueChange);
      window.removeEventListener("kanak_auth_changed", handleAuthChanged);
      clearInterval(interval);
    };
  }, [queryClient, toast, refreshCounts]);

  return {
    isOnline,
    pendingDraftsCount,
    queuedItems,
    lastOnlineAt,
    syncNow,
    discardItem,
    clearAllPending,
    isSyncing,
  };
}
