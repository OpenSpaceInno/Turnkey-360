import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { useGetCurrentUser, useListUsers } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { ROLE_CONFIG, hasUserPermission } from "@/lib/role-navigation";
import {
  clearUserSessionStorage,
  getConfiguredApiBaseUrl,
  parseJsonResponseSafely,
} from "@/lib/authFetch";
import {
  User,
  Lock,
  Users,
  RefreshCw,
  LogOut,
  Search,
  CheckCircle2,
  Wifi,
  WifiOff,
  Trash2,
  AlertCircle,
} from "lucide-react";

export default function MobileSettingsPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: user } = useGetCurrentUser();
  const activeRole = user?.activeRole || "viewer";
  const roleMeta = ROLE_CONFIG[activeRole] || {
    label: "Team Member",
    shortLabel: "Staff",
    badgeClass: "bg-muted text-foreground",
  };
  const isAdmin = activeRole === "admin" || hasUserPermission(user, "users:manage");
  const isNative = Capacitor.isNativePlatform();
  const {
    isOnline,
    pendingDraftsCount,
    queuedItems,
    syncNow,
    discardItem,
    clearAllPending,
    isSyncing,
  } = useOfflineSync();

  const { data: rawUsers } = useListUsers({
    query: { enabled: isAdmin } as any,
  });
  const users = Array.isArray(rawUsers) ? rawUsers : [];

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [staffSearch, setStaffSearch] = useState("");
  const [showAllStaff, setShowAllStaff] = useState(false);

  const filteredUsers = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u: any) =>
        (u.name || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.activeRole || "").toLowerCase().includes(q),
    );
  }, [users, staffSearch]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast({
        title: "Password too short",
        description: "Please enter at least 6 characters.",
        variant: "destructive",
      });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      await parseJsonResponseSafely(res);
      setCurrentPassword("");
      setNewPassword("");
      toast({
        title: "Password Updated",
        description: "Your login password has been changed.",
      });
    } catch (err: any) {
      toast({
        title: "Could not change password",
        description: err?.message || "Please check your current password.",
        variant: "destructive",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogout = async () => {
    clearUserSessionStorage();
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network failure on sign out
    }
    queryClient.clear();
    setLocation("/login");
  };

  return (
    <div className="space-y-4 pb-6">
      <div className="pt-1">
        <h1 className="text-xl font-black tracking-tight text-foreground">
          {isAdmin ? "Settings & Administration" : "My Profile & Settings"}
        </h1>
        <p className="text-xs text-muted-foreground">
          Manage your account, password, sync status, and access
        </p>
      </div>

      {/* Account Summary */}
      <Card className="rounded-2xl border-border/80">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
            <User className="w-5 h-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-sm text-foreground truncate">{user?.name || "Team Member"}</p>
            <p className="text-xs text-muted-foreground truncate">{user?.email || ""}</p>
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              <Badge variant="outline" className={`text-[10px] font-semibold ${roleMeta.badgeClass}`}>
                {roleMeta.label}
              </Badge>
              {(user as any)?.designation && (
                <span className="text-[11px] text-muted-foreground truncate">
                  {(user as any).designation}
                </span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Change Password */}
      <Card className="rounded-2xl border-border/80">
        <CardContent className="p-4 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-primary" /> Change Password
          </h2>
          <form onSubmit={handleChangePassword} className="space-y-2.5">
            <div className="space-y-1">
              <Label htmlFor="mob-cur-pw" className="text-xs">Current Password</Label>
              <Input
                id="mob-cur-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="h-9 rounded-xl text-sm"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="mob-new-pw" className="text-xs">New Password</Label>
              <Input
                id="mob-new-pw"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="h-9 rounded-xl text-sm"
                required
              />
            </div>
            <Button type="submit" disabled={savingPassword} size="sm" className="w-full h-9 rounded-xl text-xs font-semibold">
              {savingPassword ? "Updating..." : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Admin: Staff Directory */}
      {isAdmin && (
        <Card className="rounded-2xl border-border/80">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-purple-600" /> Staff Accounts ({users.length})
              </h2>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search staff by name, email, or role..."
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                className="pl-8 h-9 rounded-xl text-xs"
              />
            </div>

            <div className="divide-y divide-border/60">
              {(showAllStaff ? filteredUsers : filteredUsers.slice(0, 8)).map((u: any) => {
                const rm = ROLE_CONFIG[u.activeRole] || { shortLabel: u.activeRole, badgeClass: "bg-muted" };
                return (
                  <div key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground truncate">{u.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{u.email}</p>
                    </div>
                    <Badge variant="outline" className={`text-[10px] shrink-0 ${rm.badgeClass}`}>
                      {rm.shortLabel}
                    </Badge>
                  </div>
                );
              })}
            </div>

            {filteredUsers.length > 8 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full h-8 text-xs"
                onClick={() => setShowAllStaff((v) => !v)}
              >
                {showAllStaff ? "Show Less" : `Show All (${filteredUsers.length})`}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Offline Sync & App Connection */}
      <Card className="rounded-2xl border-border/80">
        <CardContent className="p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {isOnline ? (
                <Wifi className="w-4 h-4 text-emerald-600" />
              ) : (
                <WifiOff className="w-4 h-4 text-amber-600" />
              )}
              <span>{isOnline ? "Connected" : "Offline Mode"}</span>
            </div>
            <Badge variant="outline" className="text-[10px]">
              {pendingDraftsCount > 0 ? `${pendingDraftsCount} Pending Sync` : "All Synced"}
            </Badge>
          </div>

          {isNative && (
            <p className="text-[11px] text-muted-foreground font-mono truncate">
              Server: {getConfiguredApiBaseUrl() || "Auto-detect"}
            </p>
          )}

          {pendingDraftsCount > 0 && (
            <div className="space-y-2 pt-1">
              <div className="space-y-1.5">
                {queuedItems.map((item) => (
                  <div
                    key={item.id ?? item.idempotencyKey}
                    className="p-2.5 rounded-xl border border-border/70 bg-muted/40 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="font-semibold truncate">{item.label}</p>
                      {item.lastError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 flex items-start gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
                          <span>{item.lastError}</span>
                        </p>
                      )}
                    </div>
                    {item.id != null && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Discard ${item.label}`}
                        onClick={() => void discardItem(item.id!)}
                        className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSyncing}
                  onClick={() => void clearAllPending()}
                  className="h-9 rounded-xl text-xs text-destructive border-destructive/30 hover:bg-destructive/10 gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Discard
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!isOnline || isSyncing}
                  onClick={() => syncNow()}
                  className="flex-1 h-9 rounded-xl text-xs gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                  Sync Pending Items Now
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Button
        variant="outline"
        onClick={handleLogout}
        className="w-full h-11 rounded-xl text-sm font-semibold text-destructive border-destructive/30 hover:bg-destructive/10 gap-2"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </Button>
    </div>
  );
}
