import { useState, useEffect, useCallback } from "react";
import { Capacitor } from "@capacitor/core";

const MOBILE_BREAKPOINT = 768;
const STORAGE_KEY = "kanak_force_desktop";

function checkIsMobileDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  if (Capacitor.isNativePlatform()) return true;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

function checkUrlMobileOverride(): boolean | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("mobile") === "true" || params.get("mobile") === "1" || params.get("pwa") === "1" || params.get("pwa") === "true") {
    return true;
  }
  if (params.get("desktop") === "true" || params.get("desktop") === "1") {
    return false;
  }
  return null;
}

export function useMobileMode() {
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const urlOverride = checkUrlMobileOverride();
    if (urlOverride !== null) return urlOverride;
    return window.innerWidth < MOBILE_BREAKPOINT || checkIsMobileDevice();
  });

  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  });

  const [forceDesktop, setForceDesktopState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const urlOverride = checkUrlMobileOverride();
    if (urlOverride === true) {
      localStorage.removeItem(STORAGE_KEY);
      return false;
    }
    if (urlOverride === false) {
      localStorage.setItem(STORAGE_KEY, "true");
      return true;
    }
    return localStorage.getItem(STORAGE_KEY) === "true";
  });

  useEffect(() => {
    const urlOverride = checkUrlMobileOverride();
    if (urlOverride === true) {
      setForceDesktopState(false);
      localStorage.removeItem(STORAGE_KEY);
      setIsMobileViewport(true);
      return;
    }

    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const pwaMql = window.matchMedia("(display-mode: standalone)");

    const onResize = () => {
      setIsMobileViewport(window.innerWidth < MOBILE_BREAKPOINT || checkIsMobileDevice());
    };

    const onPwaChange = (e: MediaQueryListEvent) => {
      setIsStandalonePwa(e.matches);
    };

    const onStorageChange = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setForceDesktopState(e.newValue === "true");
      }
    };

    const onLocalModeChange = () => {
      setForceDesktopState(localStorage.getItem(STORAGE_KEY) === "true");
    };

    mql.addEventListener("change", onResize);
    pwaMql.addEventListener("change", onPwaChange);
    window.addEventListener("storage", onStorageChange);
    window.addEventListener("kanak_mobile_mode_changed", onLocalModeChange);

    return () => {
      mql.removeEventListener("change", onResize);
      pwaMql.removeEventListener("change", onPwaChange);
      window.removeEventListener("storage", onStorageChange);
      window.removeEventListener("kanak_mobile_mode_changed", onLocalModeChange);
    };
  }, []);

  const setForceDesktop = useCallback((force: boolean) => {
    setForceDesktopState(force);
    if (force) {
      localStorage.setItem(STORAGE_KEY, "true");
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent("kanak_mobile_mode_changed"));
  }, []);

  const toggleForceDesktop = useCallback(() => {
    setForceDesktop(!forceDesktop);
  }, [forceDesktop, setForceDesktop]);

  const isMobileMode = (isMobileViewport || isStandalonePwa) && !forceDesktop;

  return {
    isMobileMode,
    isMobileViewport,
    isStandalonePwa,
    forceDesktop,
    setForceDesktop,
    toggleForceDesktop,
  };
}

