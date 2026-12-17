const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

function isSafeRelativePath(candidate: string): boolean {
  if (!candidate.startsWith("/")) {
    return false;
  }
  if (candidate.startsWith("//") || candidate.startsWith("/\\")) {
    return false;
  }
  if (candidate.includes("\\") || candidate.includes("://")) {
    return false;
  }
  if (CONTROL_CHARS_RE.test(candidate)) {
    return false;
  }
  return true;
}

/**
 * Sanitizes `?next=` redirect targets to prevent open redirects.
 * Only permits same-origin relative paths starting with a single `/`.
 */
export function sanitizeNextPath(
  input: string | null | undefined,
  fallback = "/"
): string {
  const safeFallback = isSafeRelativePath(fallback) ? fallback : "/";
  if (!input) {
    return safeFallback;
  }

  const trimmed = input.trim();
  return isSafeRelativePath(trimmed) ? trimmed : safeFallback;
}
