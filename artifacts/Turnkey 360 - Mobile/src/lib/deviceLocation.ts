export interface DeviceGpsCoordinates {
  latitude: string;
  longitude: string;
  formatted: string;
  accuracyMeters: number | null;
  capturedAt: number;
}

const GPS_CACHE_KEY = "kanak_last_device_gps";
const GPS_MAX_AGE_MS = 120_000;

export function getCachedDeviceGps(maxAgeMs = GPS_MAX_AGE_MS): DeviceGpsCoordinates | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(GPS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeviceGpsCoordinates;
    if (!parsed?.latitude || !parsed?.longitude) return null;
    if (Date.now() - Number(parsed.capturedAt || 0) > maxAgeMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedDeviceGps(coords: DeviceGpsCoordinates): void {
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(GPS_CACHE_KEY, JSON.stringify(coords));
    }
  } catch {
    // ignore storage errors
  }
}

function readPosition(enableHighAccuracy: boolean, timeout: number): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject(new Error("Geolocation unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy,
      timeout,
      maximumAge: 60_000,
    });
  });
}

/**
 * Automatically acquires physical device GPS coordinates, trying high accuracy first
 * and falling back to network/coarse GPS indoors so field actions stay fast.
 */
export async function detectDeviceGps(options?: {
  forceFresh?: boolean;
  timeoutMs?: number;
}): Promise<DeviceGpsCoordinates | null> {
  if (!options?.forceFresh) {
    const cached = getCachedDeviceGps();
    if (cached) return cached;
  }

  const timeoutMs = options?.timeoutMs ?? 6000;
  let pos: GeolocationPosition | null = null;

  try {
    pos = await readPosition(true, Math.min(timeoutMs, 4500));
  } catch {
    try {
      pos = await readPosition(false, timeoutMs);
    } catch {
      pos = null;
    }
  }

  if (!pos?.coords) return null;

  const latitude = pos.coords.latitude.toFixed(6);
  const longitude = pos.coords.longitude.toFixed(6);
  const result: DeviceGpsCoordinates = {
    latitude,
    longitude,
    formatted: `${latitude}, ${longitude}`,
    accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
    capturedAt: Date.now(),
  };

  saveCachedDeviceGps(result);
  return result;
}
