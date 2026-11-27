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
export const newDraft = (text = ''): Draft => ({ text, submission_id: crypto.randomUUID() });
