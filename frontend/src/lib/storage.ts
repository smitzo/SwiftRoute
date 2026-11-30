export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* The page still works when browser storage is unavailable. */
  }
}

export type Draft = { text: string; submission_id: string };
// randomUUID exists only on secure pages (HTTPS or localhost); a phone on the office network
// opening plain http:// still needs an id that makes a resend harmless.
export const newId = () =>
  crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
export const newDraft = (text = ''): Draft => ({ text, submission_id: newId() });
