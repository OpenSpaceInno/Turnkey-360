export type MobileQuickActionType =
  | "store_receive"
  | "store_issue"
  | "supervisor_muster"
  | "subcontractor_mb";

const STORAGE_KEY = "kanak_pending_mobile_action";
export const MOBILE_ACTION_EVENT = "kanak_mobile_action";

/**
 * Triggers a role-specific mobile action modal/section across routes.
 */
export function triggerMobileAction(
  action: MobileQuickActionType,
  currentLocation: string,
  navigate: (path: string) => void
): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, action);
  } catch {
    // ignore storage limits
  }

  window.dispatchEvent(new CustomEvent(MOBILE_ACTION_EVENT, { detail: { action } }));

  if (currentLocation !== "/" && currentLocation !== "/dashboard" && currentLocation !== "/index.html") {
    navigate("/");
  }
}

/**
 * Consumes a queued mobile action when a role dashboard mounts.
 */
export function consumePendingMobileAction(
  expectedActions: MobileQuickActionType[]
): MobileQuickActionType | null {
  try {
    const val = sessionStorage.getItem(STORAGE_KEY) as MobileQuickActionType | null;
    if (val && expectedActions.includes(val)) {
      sessionStorage.removeItem(STORAGE_KEY);
      return val;
    }
  } catch {
    // ignore
  }
  return null;
}
