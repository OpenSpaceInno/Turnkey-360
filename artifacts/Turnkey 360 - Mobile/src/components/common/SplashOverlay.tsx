import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { ensureNativeApiBaseUrl } from "@/lib/authFetch";
import { TurnkeyMark } from "@/components/common/TurnkeyLogo";

/**
 * Branded animated launch splash shown briefly on cold mobile/APK launch while
 * native backend endpoint discovery finishes in parallel.
 */
export function SplashOverlay() {
  const isNative = Capacitor.isNativePlatform();
  const startsOnLogin =
    typeof window !== "undefined" && window.location.pathname.includes("/login");
  const [visible, setVisible] = useState(isNative && !startsOnLogin);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;

    const minDelay = new Promise((r) => setTimeout(r, 650));
    const readyProbe = isNative ? ensureNativeApiBaseUrl().catch(() => "") : Promise.resolve("");

    Promise.all([minDelay, readyProbe]).then(() => {
      if (!active) return;
      setFading(true);
      setTimeout(() => {
        if (active) setVisible(false);
      }, 260);
    });

    const safety = setTimeout(() => {
      if (!active) return;
      setFading(true);
      setTimeout(() => {
        if (active) setVisible(false);
      }, 260);
    }, 1500);

    return () => {
      active = false;
      clearTimeout(safety);
    };
  }, [isNative, visible]);

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] safe-area-pt safe-area-pb flex flex-col items-center justify-between overflow-hidden bg-slate-950 text-white transition-opacity duration-300 ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{
        backgroundImage:
          "radial-gradient(circle at 50% 42%, rgba(30,41,59,0.95) 0%, rgba(15,23,42,1) 55%, rgba(7,11,20,1) 100%)",
      }}
      aria-label="Turnkey 360° Loading"
    >
      {/* Blueprint grid backdrop */}
      <div
        className="absolute inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.12) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />

      {/* Top amber accent rule */}
      <div className="relative z-10 w-full h-1 bg-gradient-to-r from-transparent via-amber-500 to-transparent" />

      {/* Center Emblem */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 my-auto">
        <div className="relative flex items-center justify-center mb-6">
          <div className="absolute -inset-5 rounded-full bg-amber-500/20 blur-2xl animate-pulse" />
          <div className="relative p-1.5 rounded-[26px] border border-amber-400/25 bg-slate-900/80 shadow-2xl">
            <TurnkeyMark className="w-24 h-24 rounded-2xl" />
          </div>
        </div>

        <h1 className="text-3xl font-extrabold tracking-tight leading-none">
          Turnkey <span className="text-amber-400">360°</span>
        </h1>
        <p className="text-[11px] uppercase tracking-[0.22em] text-slate-300 font-semibold mt-2.5">
          Site Operations &amp; Contracting ERP
        </p>

        {/* Sleek animated indeterminate progress bar */}
        <div className="mt-8 w-44 h-1 rounded-full bg-slate-800 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-amber-500 via-amber-300 to-amber-500 animate-pulse" />
        </div>
        <span className="mt-2.5 text-[11px] text-slate-400 tracking-wide">
          Preparing field workspace...
        </span>
      </div>

      {/* Bottom architectural footer */}
      <div className="relative z-10 pb-8 safe-area-pb text-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/80 px-3.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
          Enterprise Field Suite
        </span>
      </div>
    </div>
  );
}
