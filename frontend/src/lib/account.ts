import { api, ApiError } from './api';
import { readLocal, writeLocal } from './storage';
import type { AccountSession } from '../types/delivery';

// Email-only sign-in, as agreed for this demo: the email is the person, nothing is verified.
const KEY = 'swiftroute:account';
// Office links already opened by this session, by day, so switching days reuses them.
const OFFICES = 'swiftroute:account-offices';

export const readAccount = () => readLocal<AccountSession | null>(KEY, null);

function remember(session: AccountSession) {
  writeLocal(KEY, session);
  writeLocal(OFFICES, {});
  return session;
}

export const signIn = async (email: string) =>
  remember(await api<AccountSession>('/api/account/signin', undefined, { email }));

export const signUp = async (email: string, name: string) =>
  remember(await api<AccountSession>('/api/account/signup', undefined, { email, name }));

export function forgetAccount() {
  writeLocal(KEY, null);
  writeLocal(OFFICES, null);
}

export async function signOut() {
  const session = readAccount();
  forgetAccount();
  if (session) await api('/api/account/signout', session.token, {}).catch(() => null);
}

/** A link to this account's office for one day (today when no date is given). */
export async function officeLink(date?: string) {
  const session = readAccount();
  if (!session) throw new ApiError('Sign in with your email first.', 401);
  const links = readLocal<Record<string, string>>(OFFICES, {}) ?? {};
  if (date && links[date]) return { date, token: links[date] };
  const office = await api<{ date: string; token: string }>('/api/account/office', session.token, {
    date: date ?? null,
  });
  writeLocal(OFFICES, { ...links, [office.date]: office.token });
  return office;
}

export const officeUrl = (token: string) =>
  `${window.location.origin}/operations#${encodeURIComponent(token)}`;

/** Open an office; from another office only the #link changes, which needs a reload. */
export function goToOffice(token: string) {
  if (window.location.pathname === '/operations') {
    window.location.hash = encodeURIComponent(token);
    window.location.reload();
  } else {
    window.location.assign(officeUrl(token));
  }
}

export function dayLabel(date: string, today: string) {
  const day = new Date(date + 'T12:00:00');
  const diff = Math.round((day.getTime() - new Date(today + 'T12:00:00').getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
