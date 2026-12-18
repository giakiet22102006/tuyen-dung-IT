export const WELCOME_STORAGE_KEY = "vnitjobs:login-welcome-pending";
export const WELCOME_QUERY_PARAM = "welcome";

/**
 * Mark that the next authenticated shell mount should play the one-shot
 * LoginWelcomeSplash overlay. Safe in SSR and restricted storage contexts.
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
}

/**
 * Clear any pending welcome splash flag without triggering the overlay.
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
 * Consume the one-shot welcome trigger from either `sessionStorage` or
 * `?welcome=1` in `window.location.search`. Immediately clears storage and
 * strips `?welcome=1` via `history.replaceState` so refreshing (F5) or
 * navigating never replays the splash.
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
