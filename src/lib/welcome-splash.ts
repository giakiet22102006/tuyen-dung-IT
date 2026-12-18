export const WELCOME_STORAGE_KEY = "vnitjobs:login-welcome-pending";
export const WELCOME_QUERY_PARAM = "welcome";
export const WELCOME_COOKIE_NAME = "vn_welcome_pending";
export const WELCOME_HEADER_NAME = "x-vn-welcome";

let pendingVeilTimer: number | null = null;

function setPendingVeil(active: boolean): void {
  if (typeof document === "undefined") {
    return;
  }
  if (pendingVeilTimer !== null) {
    window.clearTimeout(pendingVeilTimer);
    pendingVeilTimer = null;
  }
  if (active) {
    document.documentElement.dataset.vnWelcomePending = "1";
    // Failsafe: never leave the transition veil stuck if navigation is cancelled
    pendingVeilTimer = window.setTimeout(() => {
      delete document.documentElement.dataset.vnWelcomePending;
      pendingVeilTimer = null;
    }, 4500);
  } else {
    delete document.documentElement.dataset.vnWelcomePending;
  }
}

function setWelcomeCookie(active: boolean): void {
  if (typeof document === "undefined") {
    return;
  }
  try {
    if (active) {
      document.cookie = `${WELCOME_COOKIE_NAME}=1; Path=/; Max-Age=30; SameSite=Lax`;
    } else {
      document.cookie = `${WELCOME_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  } catch {
    // Ignore cookie restrictions in sandboxed/private contexts.
  }
}

function hasWelcomeCookie(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  try {
    return document.cookie
      .split(";")
      .some((part) => part.trim() === `${WELCOME_COOKIE_NAME}=1`);
  } catch {
    return false;
  }
}

/**
 * Mark that the next authenticated shell mount should play the one-shot
 * LoginWelcomeSplash overlay with zero flash of the underlying dashboard:
 * - Persists `sessionStorage` + short-lived 30s cookie (picked up by `proxy.ts` for SSR Frame 0)
 * - Activates an instant Daylight transition veil on `<html data-vn-welcome-pending="1">`
 */
export function markLoginWelcomePending(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(WELCOME_STORAGE_KEY, "1");
  } catch {
    // Ignore storage quota or private-mode security errors.
  }
  setWelcomeCookie(true);
  setPendingVeil(true);
}

/**
 * Clear any pending welcome splash flags and transition veil without triggering the overlay.
 */
export function clearLoginWelcomePending(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.removeItem(WELCOME_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
  setWelcomeCookie(false);
  setPendingVeil(false);
}

/**
 * Release the `<html data-vn-welcome-pending="1">` veil once the real splash is mounted.
 */
export function releaseLoginWelcomeVeil(): void {
  setPendingVeil(false);
}

/**
 * Append `?welcome=1` safely to a sanitized internal redirect path (used for
 * full-page OAuth round-trips where sessionStorage could be cleared across hops).
 * Always preserves existing query parameters and hash fragments.
 */
export function appendWelcomeQuery(path: string): string {
  const safeInput = path.trim();
  const basePath = safeInput.startsWith("/") && !safeInput.startsWith("//") ? safeInput : "/candidate";

  const hashIdx = basePath.indexOf("#");
  const withoutHash = hashIdx >= 0 ? basePath.slice(0, hashIdx) : basePath;
  const hash = hashIdx >= 0 ? basePath.slice(hashIdx) : "";

  const queryIdx = withoutHash.indexOf("?");
  const pathname = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const search = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : "";

  const params = new URLSearchParams(search);
  params.set(WELCOME_QUERY_PARAM, "1");
  const nextQuery = params.toString();

  return `${pathname}?${nextQuery}${hash}`;
}

/**
 * Consume the one-shot welcome trigger from `sessionStorage`, the 30s cookie, or
 * `?welcome=1` in `window.location.search`. Immediately clears storage/cookie and
 * strips `?welcome=1` via `history.replaceState` so refreshing (F5) never replays it.
 */
export function consumeLoginWelcome(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  let triggered = false;

  try {
    if (window.sessionStorage.getItem(WELCOME_STORAGE_KEY) === "1") {
      triggered = true;
      window.sessionStorage.removeItem(WELCOME_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors.
  }

  if (hasWelcomeCookie()) {
    triggered = true;
    setWelcomeCookie(false);
  }

  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get(WELCOME_QUERY_PARAM) === "1") {
      triggered = true;
      params.delete(WELCOME_QUERY_PARAM);
      const remaining = params.toString();
      const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  } catch {
    // Ignore history API restrictions.
  }

  return triggered;
}
