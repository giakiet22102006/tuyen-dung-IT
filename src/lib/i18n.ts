import viMessages from "@/messages/vi.json";

type NestedKeyOf<T> = T extends object
  ? {
      [K in Extract<keyof T, string>]: T[K] extends object ? `${K}.${NestedKeyOf<T[K]>}` : K;
    }[Extract<keyof T, string>]
  : never;

export type MessageKey = NestedKeyOf<typeof viMessages>;

function lookupMessage(key: string): string {
  const parts = key.split(".");
  let current: unknown = viMessages;

  for (const part of parts) {
    if (typeof current !== "object" || current === null || !(part in current)) {
      return key;
    }
    current = (current as Record<string, unknown>)[part];
  }

  return typeof current === "string" ? current : key;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  const template = lookupMessage(key);
  if (!params) {
    return template;
  }

  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    if (Object.prototype.hasOwnProperty.call(params, token)) {
      return String(params[token]);
    }
    return match;
  });
}
