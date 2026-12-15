import { useState } from "react";
import { useLocation, Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { getGetCurrentUserQueryKey } from "@workspace/api-client-react";
import {
  clearUserSessionStorage,
  ensureNativeApiBaseUrl,
  formatFriendlyErrorMessage,
  nativePostJson,
} from "@/lib/authFetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Shield, Eye, EyeOff, ArrowRight, AlertCircle, ArrowLeft } from "lucide-react";

export default function SuperAdminLoginPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";
  const [email, setEmail] = useState(isDemoMode ? "superadmin@turnkey360.saas" : "");
  const [password, setPassword] = useState(isDemoMode ? "SuperAdmin@123" : "");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isNative = Capacitor.isNativePlatform();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const apiBase = isNative ? await ensureNativeApiBaseUrl(false) : "";
      const data = await nativePostJson<any>(
        "/api/super-admin/auth/login",
        { email: email.trim(), password },
        apiBase,
      );
      clearUserSessionStorage();
      queryClient.clear();
      if (data?.token) {
        try {
          localStorage.setItem("kanak_auth_token", String(data.token));
        } catch {}
      }
      if (data?.id) {
        try {
          localStorage.setItem("kanak_current_user_id", String(data.id));
          localStorage.setItem("kanak_current_role", "super_admin");
          localStorage.setItem("kanak_pwa_active_role", "super_admin");
        } catch {}
      }
      queryClient.setQueryData(getGetCurrentUserQueryKey(), data);
      window.dispatchEvent(new Event("kanak_auth_changed"));
      toast({
        title: "Super Admin Authenticated",
        description: "SaaS Product Control Console unlocked.",
      });
      setLocation("/super-admin");
    } catch (err: any) {
      setError(formatFriendlyErrorMessage(err, "Invalid Super Admin credentials"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
              <Shield className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">Product Admin Portal</h1>
              <p className="text-xs text-slate-400">SaaS Tenants, Domains &amp; Module Governance</p>
            </div>
          </div>
          <Badge variant="outline" className="border-amber-400/30 text-amber-300 bg-amber-500/10 text-[10px]">
            SUPER ADMIN
          </Badge>
        </div>

        {error && (
          <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-950/50 text-rose-200 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-300">Super Admin Email</Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="bg-slate-950 border-slate-700 text-white h-11"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold text-slate-300">Password</Label>
              {isDemoMode && <span className="text-[11px] text-slate-400">Demo: SuperAdmin@123</span>}
            </div>
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="bg-slate-950 border-slate-700 text-white h-11 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-3 text-slate-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold gap-2"
          >
            <span>{loading ? "Signing In..." : "Access Super Admin Console"}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </form>

        <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <Link href="/login" className="inline-flex items-center gap-1.5 hover:text-white">
            <ArrowLeft className="w-3.5 h-3.5" /> Workspace User Login
          </Link>
          <span>Local SaaS Mode</span>
        </div>
      </div>
    </div>
  );
}
