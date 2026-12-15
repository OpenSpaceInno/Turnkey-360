import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { getGetCurrentUserQueryKey } from "@workspace/api-client-react";
import {
  clearVerifiedNativeApiCache,
  ensureNativeApiBaseUrl,
  formatFriendlyErrorMessage,
  nativePostJson,
  resetNativeApiBaseUrl,
} from "@/lib/authFetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useTenantConfig } from "@/hooks/useTenantConfig";
import {
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  Shield,
} from "lucide-react";
import { TurnkeyLogo, TurnkeyMark } from "@/components/common/TurnkeyLogo";

export default function LoginPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { productTitle, tagline } = useTenantConfig();

  const isDemoMode = import.meta.env.VITE_DEMO_MODE === "true";
  const [email, setEmail] = useState(isDemoMode ? "ananya.rao@kanak.in" : "");
  const [password, setPassword] = useState(isDemoMode ? "Kanak@123" : "");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    if (!isNative) return;
    let active = true;
    // Clear any stale saved URL from older sessions so auto-detect probes fresh LAN/USB endpoints
    resetNativeApiBaseUrl();
    ensureNativeApiBaseUrl(true)
      .then((verified) => {
        if (active && verified) {
          queryClient.invalidateQueries({ queryKey: ["workspace_config"] });
        }
      })
      .catch(() => {
        // Retry automatically on Sign In click
      });
    return () => {
      active = false;
    };
  }, [isNative, queryClient]);

  const executeLogin = async (credentials: { email?: string; password?: string; userId?: number }) => {
    setIsLoading(true);
    setErrorMessage(null);
    const payload = {
      ...credentials,
      ...(credentials.email ? { email: credentials.email.trim() } : {}),
    };

    try {
      const attemptLogin = async (forceDiscover: boolean) => {
        const apiBase = isNative ? await ensureNativeApiBaseUrl(forceDiscover) : "";
        return nativePostJson<any>("/api/auth/login", payload, apiBase);
      };

      let data: any;
      try {
        data = await attemptLogin(false);
      } catch (firstErr: any) {
        const msg = String(firstErr?.message || "").toLowerCase();
        const isHttpApiRejection =
          msg.includes("invalid email") ||
          msg.includes("user not found") ||
          msg.includes("password") ||
          msg.includes("deactivated") ||
          msg.includes("too many login");
        if (isNative && !isHttpApiRejection) {
          clearVerifiedNativeApiCache();
          resetNativeApiBaseUrl();
          data = await attemptLogin(true);
        } else {
          throw firstErr;
        }
      }

      if (data?.id) {
        try {
          localStorage.removeItem("kanak_active_project_id");
          localStorage.removeItem("kanak_attendance_status");
          localStorage.removeItem("kanak_checkin_time");
          localStorage.setItem("kanak_current_user_id", String(data.id));
          if (data?.tenantId) {
            localStorage.setItem("kanak_current_tenant_id", String(data.tenantId));
          }
          if (data?.token) {
            localStorage.setItem("kanak_auth_token", String(data.token));
          }
        } catch {}
      }

      if (data?.activeRole) {
        localStorage.setItem("kanak_pwa_active_role", data.activeRole);
      } else if (data?.role) {
        localStorage.setItem("kanak_pwa_active_role", data.role);
      }

      queryClient.clear();
      queryClient.setQueryData(getGetCurrentUserQueryKey(), data);
      window.dispatchEvent(new Event("kanak_auth_changed"));

      toast({
        title: `Welcome, ${data.name}!`,
        description: `Successfully signed in as ${data.designation || data.activeRole.replace("_", " ")}.`,
      });

      const isPlatformSession = data?.scope === "platform" || data?.activeRole === "super_admin";
      setLocation(isPlatformSession ? "/super-admin" : "/");
    } catch (err: any) {
      const friendly = formatFriendlyErrorMessage(
        err,
        "Unable to sign in. Please check your credentials and network connection.",
      );
      setErrorMessage(friendly);
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeLogin({ email, password });
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-background safe-area-pt safe-area-pb">
      {/* Left side (Desktop only): Premium Architecture & Brand Canvas */}
      <div className="hidden md:flex md:w-5/12 lg:w-1/2 relative bg-sidebar text-sidebar-foreground p-8 md:p-12 flex-col justify-between overflow-hidden">
        {/* Architectural Background Overlay with Subtle Gradient */}
        <div
          className="absolute inset-0 opacity-15 bg-cover bg-center pointer-events-none mix-blend-luminosity"
          style={{
            backgroundImage:
              'url("https://images.unsplash.com/photo-1541888946425-d0fbb1861593?q=80&w=1600&auto=format&fit=crop")',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-sidebar via-sidebar/90 to-transparent pointer-events-none" />

        {/* Brand Header */}
        <div className="relative z-10 space-y-3">
          <TurnkeyLogo size="lg" subtitle="360° Operations & ERP" inverted />
          <Badge variant="outline" className="text-[11px] border-primary/30 text-primary bg-primary/10">
            Multi-Domain Turnkey &amp; Project ERP
          </Badge>
        </div>

        {/* Narrative & Metrics */}
        <div className="relative z-10 my-auto py-8 space-y-6">
          <h2 className="text-2xl lg:text-3xl font-extrabold tracking-tight text-white leading-tight">
            Integrated Pre-Execution, Delivery &amp; Financial Control.
          </h2>
          <p className="text-sidebar-foreground/75 text-sm leading-relaxed max-w-md">
            Streamlining interiors, construction, manufacturing, estimation, field logs, procurement 3-way matching,
            and compliant invoicing into an authoritative single source of truth.
          </p>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-sidebar-border/60 max-w-md">
            <div>
              <div className="text-2xl font-bold text-primary">8+</div>
              <div className="text-[11px] text-sidebar-foreground/60">Industry Blueprints</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-white">360°</div>
              <div className="text-[11px] text-sidebar-foreground/60">Site &amp; Office Sync</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-emerald-400">99.2%</div>
              <div className="text-[11px] text-sidebar-foreground/60">On-Time Handover</div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="relative z-10 text-xs text-sidebar-foreground/50 flex items-center justify-between">
          <span>Turnkey 360° ERP v2.4</span>
          <span>ISO 9001:2015 &amp; Multi-Tax Compliant</span>
        </div>
      </div>

      {/* Right side: Login Form & Branding */}
      <div className="flex-1 flex items-start md:items-center justify-center px-4 pt-2 pb-6 md:p-12 lg:p-16">
        <div className="w-full max-w-md space-y-4">
          {/* Mobile & APK Architectural Brand Header directly on top of Sign In */}
          <div className="md:hidden relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 px-5 py-5 text-white border border-amber-500/25 shadow-lg">
            <div
              className="absolute inset-0 opacity-15 pointer-events-none"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(148,163,184,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.18) 1px, transparent 1px)",
                backgroundSize: "24px 24px",
              }}
            />
            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="p-1 rounded-2xl border border-amber-400/35 bg-slate-900/80 shadow-md shrink-0">
                  <TurnkeyMark className="w-12 h-12 rounded-xl" />
                </div>
                <div>
                  <div className="font-extrabold text-xl tracking-tight leading-none">
                    {productTitle}
                  </div>
                  <span className="text-[10px] uppercase tracking-[0.16em] text-slate-300 font-semibold mt-1.5 block">
                    {tagline}
                  </span>
                </div>
              </div>
              <Badge
                variant="outline"
                className="text-[10px] border-amber-400/40 text-amber-300 bg-amber-500/10 shrink-0"
              >
                Field Suite
              </Badge>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-foreground">Sign in to your account</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Enter your work email and password to access your workspace.
            </p>
          </div>

          {errorMessage && (
            <div className="p-3 text-sm rounded-lg bg-destructive/10 border border-destructive/20 text-destructive flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Work Email Address</Label>
              <Input
                id="login-email"
                type="email"
                placeholder="name@kanak.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="login-password">Password</Label>
                {isDemoMode && <span className="text-xs text-muted-foreground">Demo: Kanak@123</span>}
              </div>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button type="submit" disabled={isLoading} className="w-full gap-2">
              {isLoading ? (
                "Signing In..."
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <div className="pt-3 border-t border-border/70 flex items-center justify-between text-xs text-muted-foreground">
            <span>Platform Governance</span>
            <Link
              href="/super-admin/login"
              className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary transition-colors"
            >
              <Shield className="h-3.5 w-3.5 text-amber-500" />
              <span>Super Admin Portal</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

