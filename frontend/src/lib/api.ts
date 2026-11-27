const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, token?: string, body?: unknown): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      signal: controller.signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = data?.detail;
      const message =
        typeof detail === 'string'
          ? detail
          : detail?.message || (Array.isArray(detail) ? detail[0]?.msg : null);
      throw new ApiError(
        message || 'The request could not be completed. Refresh and try again.',
        response.status,
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      navigator.onLine
        ? 'The demo is taking longer to respond. Please try again.'
        : 'You are offline. Your draft stays on this device.',
    );
  } finally {
    clearTimeout(timer);
  }
}

export const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export const windowLabel = (start: number | null, end: number | null) =>
  start === null ? 'Unscheduled' : `${clock(start)}${end === null ? ' onward' : '–' + clock(end)}`;
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Please try again.';
export const driverLink = (token: string) =>
  `${window.location.origin}/driver#${encodeURIComponent(token)}`;
export const customerLink = (token: string) =>
  `${window.location.origin}/customer#${encodeURIComponent(token)}`;
export const sourceTime = (time: string) =>
  new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(time));
