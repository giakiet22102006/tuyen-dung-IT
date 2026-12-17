/**
 * Normalizes a Supabase server API key by trimming whitespace and stripping
 * accidental wrapping single or double quotes from env configuration.
 */
export function normalizeSupabaseKey(rawKey: string): string {
  let clean = rawKey.trim();

  while (
    clean.length >= 2 &&
    ((clean.startsWith('"') && clean.endsWith('"')) ||
      (clean.startsWith("'") && clean.endsWith("'")))
  ) {
    clean = clean.slice(1, -1).trim();
  }

  return clean;
}

/**
 * Returns true only for legacy 3-segment Compact JWS/JWT keys (`header.payload.signature`).
 * Modern opaque Supabase secret keys (`sb_secret_...`) are NOT JWTs and must not be
 * sent in `Authorization: Bearer` (Supabase Storage/Realtime 2026 rejects them with ERR_JWS_INVALID).
 */
export function isCompactJwtKey(cleanKey: string): boolean {
  const parts = cleanKey.split(".");
  return parts.length === 3 && parts.every((part) => part.length > 0);
}

/**
 * Builds server-side HTTP headers for Supabase Storage and Realtime REST APIs.
 * - Always attaches `apikey: cleanKey`.
 * - Attaches `Authorization: Bearer ${cleanKey}` ONLY for legacy 3-segment JWT keys.
 * - Never includes `Authorization` for modern `sb_secret_...` opaque keys.
 */
export function buildSupabaseServerHeaders(
  rawKey: string,
  extraHeaders?: Record<string, string>
): Record<string, string> {
  const cleanKey = normalizeSupabaseKey(rawKey);
  if (!cleanKey) {
    throw new Error("Supabase server API key is empty.");
  }

  const headers: Record<string, string> = {
    ...extraHeaders,
    apikey: cleanKey,
  };

  if (isCompactJwtKey(cleanKey)) {
    headers.Authorization = `Bearer ${cleanKey}`;
  }

  return headers;
}
