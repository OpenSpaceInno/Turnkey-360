import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import { setBaseUrl } from "@workspace/api-client-react";
import App from "./App";
import { getConfiguredApiBaseUrl, installAuthFetchInterceptor } from "./lib/authFetch";
import "./index.css";

installAuthFetchInterceptor();

// Configure API base URL from runtime override (Android APK) or VITE_API_URL
const apiUrl = getConfiguredApiBaseUrl();
if (apiUrl) {
  setBaseUrl(apiUrl);
}

// Register Turnkey Field Operations Service Worker (web/PWA only, skipped inside Capacitor native APK)
if (typeof window !== "undefined" && "serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        console.log("[Turnkey PWA] Service Worker registered:", reg.scope);
      })
      .catch((err) => {
        console.warn("[Turnkey PWA] Service Worker registration failed:", err);
      });
  });
}

createRoot(document.getElementById("root")!).render(<App />);
