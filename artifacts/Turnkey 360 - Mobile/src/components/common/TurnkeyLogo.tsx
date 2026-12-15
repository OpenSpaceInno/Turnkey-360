import { cn } from "@/lib/utils";

interface TurnkeyMarkProps {
  className?: string;
}

export function TurnkeyMark({ className }: TurnkeyMarkProps) {
  return (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="t360Bg" x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="t360Gold" x1="96" y1="96" x2="416" y2="416" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill="url(#t360Bg)" />
      <rect x="20" y="20" width="472" height="472" rx="96" stroke="#334155" strokeOpacity="0.55" strokeWidth="4" />
      <path
        d="M366 132C336 105 298 90 256 90C164.32 90 90 164.32 90 256C90 347.68 164.32 422 256 422C347.68 422 422 347.68 422 256C422 232 416.8 209.2 407.6 188.6"
        stroke="url(#t360Gold)"
        strokeWidth="26"
        strokeLinecap="round"
      />
      <circle cx="388" cy="152" r="19" stroke="#FBBF24" strokeWidth="11" fill="#0F172A" />
      <path d="M174 190H338V226H276V350H236V226H174V190Z" fill="#F8FAFC" />
      <path d="M204 350H308L292 372H220L204 350Z" fill="#F59E0B" />
    </svg>
  );
}

interface TurnkeyLogoProps {
  size?: "sm" | "md" | "lg";
  subtitle?: string;
  inverted?: boolean;
  className?: string;
}

export function TurnkeyLogo({
  size = "md",
  subtitle = "Site Operations & ERP",
  inverted = false,
  className,
}: TurnkeyLogoProps) {
  const markSize =
    size === "sm" ? "w-8 h-8" : size === "lg" ? "w-11 h-11" : "w-9 h-9";
  const titleClass =
    size === "sm" ? "text-sm" : size === "lg" ? "text-xl" : "text-base";

  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <TurnkeyMark className={cn(markSize, "rounded-xl shadow-xs")} />
      <div className="min-w-0">
        <div
          className={cn(
            "font-extrabold tracking-tight leading-tight flex items-center gap-0.5",
            titleClass,
            inverted ? "text-white" : "text-foreground"
          )}
        >
          <span>Turnkey</span>
          <span className="text-amber-500">360°</span>
        </div>
        {subtitle && (
          <div
            className={cn(
              "text-[10px] font-semibold uppercase tracking-wider truncate",
              inverted ? "text-slate-300" : "text-muted-foreground"
            )}
          >
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
