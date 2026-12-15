import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { setBaseUrl } from "@workspace/api-client-react";

declare const __TURNKEY_NATIVE_API_CANDIDATES__: string[] | undefined;

const USER_SCOPED_STORAGE_KEYS = [
  "kanak_current_user_id",
  "kanak_current_tenant_id",
  "kanak_auth_token",
  "kanak_current_role",
  "kanak_pwa_active_role",
  "kanak_active_project_id",
  "kanak_attendance_status",
  "kanak_checkin_time",
  "kanak_attendance_record_id",
];

const API_BASE_STORAGE_KEY = "kanak_api_base_url";

export function sanitizeApiBaseUrl(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(candidate)) {
    const hostPart = candidate.split("/")[0] || "";
    const looksLikeIpOrLocalPort =
      /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(hostPart) ||
      /^(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?$/i.test(hostPart) ||
      /:(3000|5173|8080|80)$/.test(hostPart);
    candidate = `${looksLikeIpOrLocalPort ? "http" : "https"}://${candidate}`;
  }

  let clean = candidate;
  try {
    const parsed = new URL(candidate);
    clean = parsed.origin;
  } catch {
    clean = candidate.replace(/[?#].*$/, "").replace(/\/+$/, "");
  }
  if (Capacitor.isNativePlatform()) {
    try {
      const host = new URL(clean).hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") {
        return "";
      }
    } catch {
      return "";
    }
  }
  return clean;
}

export function getNativeApiCandidates(): string[] {
  const candidates: string[] = [];
  const pushUnique = (raw?: string | null) => {
    const clean = sanitizeApiBaseUrl(raw);
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  try {
    if (typeof window !== "undefined") {
      pushUnique(window.localStorage.getItem(API_BASE_STORAGE_KEY));
    }
  } catch {
    // ignore storage errors
  }

  pushUnique(import.meta.env.VITE_API_URL);

  if (typeof __TURNKEY_NATIVE_API_CANDIDATES__ !== "undefined" && Array.isArray(__TURNKEY_NATIVE_API_CANDIDATES__)) {
    for (const c of __TURNKEY_NATIVE_API_CANDIDATES__) {
      pushUnique(c);
    }
  }

  // Always ensure USB ADB reverse & Emulator bridge fallbacks are available
  if (Capacitor.isNativePlatform()) {
    pushUnique("http://127.0.0.1:3000");
    pushUnique("http://10.0.2.2:3000");
  }

  return candidates;
}

export function getConfiguredApiBaseUrl(): string {
  if (!Capacitor.isNativePlatform()) {
    return sanitizeApiBaseUrl(import.meta.env.VITE_API_URL);
  }
  const candidates = getNativeApiCandidates();
  return candidates[0] || "";
}

export function setConfiguredApiBaseUrl(url: string | null): void {
  const clean = sanitizeApiBaseUrl(url);
  try {
    if (typeof window !== "undefined") {
      if (clean) {
        window.localStorage.setItem(API_BASE_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(API_BASE_STORAGE_KEY);
      }
    }
  } catch {
    // ignore
  }
  setBaseUrl(clean || null);
}

let verifiedNativeBasePromise: Promise<string> | null = null;
let lastVerifiedNativeBase: string | null = null;

async function probeApiHealth(baseUrl: string, timeoutMs = 6000): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const nativeRes = await Promise.race([
      CapacitorHttp.request({
        url: `${baseUrl}/api/health`,
        method: "GET",
        headers: {
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Connection timed out")), timeoutMs),
      ),
    ]);

    const status = Number(nativeRes.status || 0);
    let data: any = nativeRes.data;
    if (typeof data === "string") {
      const trimmed = data.trimStart();
      if (!trimmed || trimmed.startsWith("<")) {
        throw new Error(`Invalid health response (${status})`);
      }
      data = JSON.parse(trimmed);
    }
    if (status < 200 || status >= 300 || !data || data.status !== "ok") {
      throw new Error(`Unhealthy server response (${status})`);
    }
    return baseUrl;
  }

  const res = await Promise.race([
    fetch(`${baseUrl}/api/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
    }),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Connection timed out")), timeoutMs),
    ),
  ]);

  const raw = await res.text();
  const trimmed = raw.trimStart();
  if (!res.ok || trimmed.startsWith("<")) {
    throw new Error(`Invalid health response (${res.status})`);
  }
  const data = JSON.parse(trimmed);
  if (!data || data.status !== "ok") {
    throw new Error("Unhealthy server response");
  }
  return baseUrl;
}

export interface NativeProbeAttempt {
  url: string;
  ok: boolean;
  ms: number;
  reason?: string;
}

export interface NativeProbeReport {
  connectedUrl: string | null;
  attempts: NativeProbeAttempt[];
}

export async function probeNativeDiagnostics(forceRefresh = false): Promise<NativeProbeReport> {
  if (!Capacitor.isNativePlatform()) {
    const cfg = getConfiguredApiBaseUrl();
    return { connectedUrl: cfg || window.location.origin, attempts: [] };
  }
  const candidates = getNativeApiCandidates();
  if (!forceRefresh && lastVerifiedNativeBase && candidates.includes(lastVerifiedNativeBase)) {
    return {
      connectedUrl: lastVerifiedNativeBase,
      attempts: [{ url: lastVerifiedNativeBase, ok: true, ms: 0 }],
    };
  }

  const attempts = await Promise.all(
    candidates.map(async (url): Promise<NativeProbeAttempt> => {
      const started = Date.now();
      try {
        await probeApiHealth(url, 4500);
        return { url, ok: true, ms: Date.now() - started };
      } catch (err: any) {
        return {
          url,
          ok: false,
          ms: Date.now() - started,
          reason: err?.message || "Unreachable",
        };
      }
    }),
  );

  const firstWinner = attempts.find((a) => a.ok)?.url || null;
  if (firstWinner) {
    lastVerifiedNativeBase = firstWinner;
    setConfiguredApiBaseUrl(firstWinner);
  }
  return { connectedUrl: firstWinner, attempts };
}

export async function ensureNativeApiBaseUrl(forceRefresh = false): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    return getConfiguredApiBaseUrl();
  }
  if (!forceRefresh && lastVerifiedNativeBase) {
    return lastVerifiedNativeBase;
  }
  if (!forceRefresh && verifiedNativeBasePromise) {
    return verifiedNativeBasePromise;
  }

  const candidates = getNativeApiCandidates();
  if (candidates.length === 0) {
    throw new Error(
      "Unable to locate a Turnkey 360° server endpoint. Tap Server Connection below to enter your server URL.",
    );
  }

  verifiedNativeBasePromise = (async () => {
    try {
      const winner = await Promise.any(candidates.map((c) => probeApiHealth(c, 5000)));
      lastVerifiedNativeBase = winner;
      setConfiguredApiBaseUrl(winner);
      return winner;
    } catch {
      lastVerifiedNativeBase = null;
      const tried = candidates.map((c) => c.replace(/^https?:\/\//, "")).slice(0, 3).join(", ");
      throw new Error(
        `Unable to reach Turnkey 360° server (tried ${tried}). Ensure Wi-Fi matches your PC and the backend server is running.`,
      );
    } finally {
      verifiedNativeBasePromise = null;
    }
  })();

  return verifiedNativeBasePromise;
}

/**
 * Performs JSON POST directly through CapacitorHttp on native Android (or fetch on Web)
 * so auth calls never hit WebView mixed-content or CORS blocks.
 */
export async function nativePostJson<T = any>(
  path: string,
  payload: Record<string, any>,
  apiBase?: string,
): Promise<T> {
  const cleanBase = sanitizeApiBaseUrl(apiBase || getConfiguredApiBaseUrl());
  const targetUrl = cleanBase ? `${cleanBase}${path}` : path;

  if (Capacitor.isNativePlatform() && /^https?:\/\//i.test(targetUrl)) {
    const nativeRes = await Promise.race([
      CapacitorHttp.request({
        url: targetUrl,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Cache-Control": "no-cache",
        },
        data: payload,
        connectTimeout: 6000,
        readTimeout: 10000,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Server connection timed out")), 11000),
      ),
    ]);

    const status = Number(nativeRes.status || 0);
    let data: any = nativeRes.data;
    if (typeof data === "string") {
      const normalized = data.replace(/^\uFEFF/, "").trim();
      if (normalized.startsWith("<")) {
        throw new Error("Received a web page instead of Turnkey 360° API response. Check your server port (3000).");
      }
      data = normalized ? JSON.parse(normalized) : null;
    }
    if (status < 200 || status >= 300) {
      throw new Error(
        data?.error || data?.message || `Sign in failed (HTTP ${status}). Please check your credentials.`,
      );
    }
    return data as T;
  }

  const res = await fetch(targetUrl, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponseSafely<T>(res);
}

export function clearVerifiedNativeApiCache(): void {
  lastVerifiedNativeBase = null;
  verifiedNativeBasePromise = null;
}

export function getSavedCustomApiBaseUrl(): string {
  try {
    if (typeof window !== "undefined") {
      return sanitizeApiBaseUrl(window.localStorage.getItem(API_BASE_STORAGE_KEY));
    }
  } catch {
    // ignore storage errors
  }
  return "";
}

export async function testAndSaveNativeApiBaseUrl(rawUrl: string): Promise<string> {
  const clean = sanitizeApiBaseUrl(rawUrl);
  if (!clean) {
    throw new Error("Please enter a valid server URL (for example https://...trycloudflare.com or http://192.168.0.3:3000).");
  }
  await probeApiHealth(clean, 6000);
  lastVerifiedNativeBase = clean;
  setConfiguredApiBaseUrl(clean);
  return clean;
}

export function resetNativeApiBaseUrl(): void {
  clearVerifiedNativeApiCache();
  setConfiguredApiBaseUrl(null);
}

export function formatFriendlyErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const dataObj = err && typeof err === "object" ? (err as any).data : null;
  const dataMsg =
    (typeof dataObj?.error === "string" && dataObj.error.trim()) ||
    (typeof dataObj?.message === "string" && dataObj.message.trim()) ||
    (typeof dataObj?.detail === "string" && dataObj.detail.trim()) ||
    "";

  const raw =
    dataMsg ||
    (err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : fallback);
  let msg = (raw || "").trim();
  if (!msg) return fallback;

  // Strip technical "HTTP 400 Bad Request:" or "HTTP 500 Internal Server Error:" prefixes from ApiError
  msg = msg.replace(/^HTTP\s+\d{3}(?:\s+[A-Za-z\s-]+)?:\s*/i, "").trim();
  if (!msg) return fallback;

  const lower = msg.toLowerCase();
  if (
    lower.includes("<!doctype") ||
    lower.includes("<html") ||
    lower.includes("unexpected token '<'") ||
    lower.includes("is not valid json") ||
    lower.includes("json.parse") ||
    lower.includes("failed to parse response")
  ) {
    return "Received an unexpected response from the server instead of data. Please check your connection or verify the Turnkey 360° server is online.";
  }
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network request failed") ||
    lower.includes("load failed") ||
    lower.includes("err_connection") ||
    lower.includes("econnrefused")
  ) {
    return "Unable to reach the Turnkey 360° server. Please check your Wi-Fi or mobile data and ensure the server is running.";
  }
  if (lower.includes("timed out") || lower.includes("aborterror")) {
    return "Server connection timed out. Please check your network signal and try again.";
  }
  if (
    /\b(er_[a-z0-9_]+|drizzle|sql syntax|cannot read propert|undefined is not|is not a function|internal server error)\b/i.test(
      msg,
    )
  ) {
    return fallback;
  }
  return msg;
}

export async function parseJsonResponseSafely<T = any>(res: Response): Promise<T> {
  const raw = await res.text();
  const normalized = raw.replace(/^\uFEFF/, "").trim();
  const contentType = (res.headers.get("content-type") || "").toLowerCase();

  if (
    normalized.startsWith("<") ||
    contentType.includes("text/html")
  ) {
    if (res.status >= 502 && res.status <= 530) {
      throw new Error(
        "Turnkey 360° server is temporarily unavailable. Please verify the backend service is running and try again.",
      );
    }
    if (res.status === 404) {
      throw new Error(
        "Authentication service endpoint could not be reached. Please verify server connectivity and try again.",
      );
    }
    throw new Error(
      "Unable to reach the Turnkey 360° API service cleanly (received a web page instead of JSON). Please check your connection and try again.",
    );
  }

  let data: any = null;
  if (normalized.length > 0) {
    try {
      data = JSON.parse(normalized);
    } catch {
      throw new Error(
        res.ok
          ? "Received an unreadable response format from the server. Please try again."
          : `Server returned an unexpected error (HTTP ${res.status}). Please try again.`,
      );
    }
  }

  if (!res.ok) {
    throw new Error(
      data?.error ||
        data?.message ||
        `Request failed (HTTP ${res.status}). Please verify your credentials and try again.`,
    );
  }

  return data as T;
}

export function clearUserSessionStorage(): void {
  if (typeof window === "undefined") return;
  try {
    for (const key of USER_SCOPED_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    window.dispatchEvent(new Event("kanak_auth_changed"));
  } catch {
    // ignore storage access errors
  }
}

export function resolveApiUrl(url: string): string {
  const apiBase = getConfiguredApiBaseUrl();
  if (apiBase && (url.startsWith("/api") || url.startsWith("/uploads"))) {
    return `${apiBase}${url}`;
  }
  return url;
}

/**
 * Resolves uploaded image / document URLs across Web and Capacitor native APKs.
 */
export function resolveMediaUrl(url?: string | null): string {
  const raw = (url || "").trim();
  if (!raw) return "";
  if (/^(data:|blob:|https?:\/\/)/i.test(raw)) {
    return raw;
  }
  const normalized = raw.startsWith("/") ? raw : `/${raw}`;
  return resolveApiUrl(normalized);
}

export function getAuthHeaders(extraHeaders?: HeadersInit): Headers {
  const headers = new Headers(extraHeaders);
  if (typeof window !== "undefined") {
    try {
      if (!headers.has("Cache-Control")) {
        headers.set("Cache-Control", "no-cache");
      }
      if (!headers.has("Authorization")) {
        const token = window.localStorage.getItem("kanak_auth_token");
        if (token) headers.set("Authorization", `Bearer ${token}`);
      }
      if (!headers.has("x-user-id")) {
        const uid = window.localStorage.getItem("kanak_current_user_id");
        if (uid) headers.set("x-user-id", uid);
      }
    } catch {
      // ignore storage access errors
    }
  }
  return headers;
}

export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof input === "string") {
    return fetch(resolveApiUrl(input), {
      credentials: "include",
      ...init,
      headers: getAuthHeaders(init?.headers),
    });
  }
  return fetch(input, {
    credentials: "include",
    ...init,
    headers: getAuthHeaders(init?.headers),
  });
}

let interceptorInstalled = false;

export function installAuthFetchInterceptor(): void {
  if (interceptorInstalled || typeof window === "undefined") return;
  interceptorInstalled = true;
  const nativeFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const apiBase = getConfiguredApiBaseUrl();
    const urlStr = typeof input === "string" ? input : input instanceof Request ? input.url : String(input);
    const isApiCall =
      urlStr.startsWith("/api") ||
      urlStr.startsWith("/uploads") ||
      urlStr.includes("/api/") ||
      urlStr.includes("/uploads/") ||
      (apiBase.length > 0 && urlStr.startsWith(apiBase));

    if (!isApiCall) {
      return nativeFetch(input, init);
    }

    const nextUrl = typeof input === "string" ? resolveApiUrl(input) : input;
    const baseHeaders =
      init?.headers ?? (input instanceof Request ? input.headers : undefined);
    const mergedHeaders = getAuthHeaders(baseHeaders);
    const method = (
      init?.method ||
      (input instanceof Request ? input.method : "GET")
    ).toUpperCase();

    const targetUrlStr = typeof nextUrl === "string" ? nextUrl : nextUrl instanceof Request ? nextUrl.url : String(nextUrl);
    const isBinaryDownload =
      targetUrlStr.includes("/pdf") ||
      targetUrlStr.includes("/tally-xml") ||
      targetUrlStr.includes("/exports/") ||
      targetUrlStr.includes("/uploads/");
    const isFormDataBody = typeof FormData !== "undefined" && init?.body instanceof FormData;

    // On native Capacitor APK, bypass WebViewLocalServer's GET /_capacitor_http_interceptor_
    // (which strips Content-Type from WebResourceResponse headers) and route directly via CapacitorHttp.request
    if (
      Capacitor.isNativePlatform() &&
      /^https?:\/\//i.test(targetUrlStr) &&
      !isBinaryDownload &&
      !isFormDataBody
    ) {
      return (async () => {
        const headerObj: Record<string, string> = {};
        mergedHeaders.forEach((v, k) => {
          headerObj[k] = v;
        });

        let payload: any = undefined;
        if (method !== "GET" && method !== "HEAD" && init?.body != null) {
          if (typeof init.body === "string") {
            const ct = (mergedHeaders.get("content-type") || "").toLowerCase();
            if (ct.includes("application/json") || init.body.trimStart().startsWith("{") || init.body.trimStart().startsWith("[")) {
              try {
                payload = JSON.parse(init.body);
              } catch {
                payload = init.body;
              }
            } else {
              payload = init.body;
            }
          } else {
            payload = init.body;
          }
        }

        const nativeRes = await Promise.race([
          CapacitorHttp.request({
            url: targetUrlStr,
            method,
            headers: headerObj,
            connectTimeout: 5000,
            readTimeout: 8000,
            ...(payload !== undefined ? { data: payload } : {}),
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Server connection timed out")), 9000),
          ),
        ]);

        const resHeaders = new Headers();
        if (nativeRes.headers && typeof nativeRes.headers === "object") {
          for (const [k, v] of Object.entries(nativeRes.headers)) {
            if (k && v != null && k.toLowerCase() !== "content-encoding" && k.toLowerCase() !== "content-length") {
              resHeaders.set(k, String(v));
            }
          }
        }

        const status = Number(nativeRes.status || 200);
        if (status === 204 || status === 205 || status === 304) {
          return new Response(null, { status, headers: resHeaders });
        }

        const ct = (resHeaders.get("content-type") || "").toLowerCase();
        const bodyText =
          nativeRes.data === undefined || nativeRes.data === null
            ? ""
            : typeof nativeRes.data === "string"
              ? nativeRes.data
              : JSON.stringify(nativeRes.data);

        if (!ct && (bodyText.trimStart().startsWith("{") || bodyText.trimStart().startsWith("["))) {
          resHeaders.set("content-type", "application/json; charset=utf-8");
        }

        return new Response(bodyText, { status, headers: resHeaders });
      })();
    }

    return nativeFetch(nextUrl, {
      credentials: init?.credentials ?? "include",
      ...init,
      headers: mergedHeaders,
    });
  };
}

export async function downloadAuthenticated(
  url: string,
  options?: { filename?: string; openInTab?: boolean }
): Promise<void> {
  const res = await authFetch(url);
  if (!res.ok) {
    await parseJsonResponseSafely(res);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);

  if (options?.openInTab) {
    window.open(objectUrl, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    return;
  }

  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = options?.filename || "export";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}
