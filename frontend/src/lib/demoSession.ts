import { readLocal, writeLocal } from './storage';
import { api, customerLink, driverLink } from './api';
import type { Example } from '../types/delivery';

export type Role = 'dispatcher' | 'driver' | 'customer';
export type DemoSession = {
  name: string;
  role: Role;
  staff: string;
  driver: string;
  customer: string;
};

const KEY = 'swiftroute:demo';

export const readSession = () => readLocal<DemoSession | null>(KEY, null);
export function saveSession(example: Example, name: string, role: Role) {
  const session: DemoSession = {
    name,
    role,
    staff: example.staff_token,
    driver: example.driver_token ?? '',
    customer: example.customer_links[0]?.token ?? '',
  };
  writeLocal(KEY, session);
  return session;
}

export const viewLabels: Record<Role, string> = {
  dispatcher: 'Dispatcher view',
  driver: 'Driver view',
  customer: 'Customer view',
};

/** Create one demo day that all three views share, ready to open in the office. */
export async function startDemo() {
  const example = await api<Example>('/api/examples', undefined, { role: 'dispatcher' });
  const session = saveSession(example, '', 'dispatcher');
  // The office should open with real work on it: load the six sample replies, which the
  // server reads in the background. A failure here only means an emptier board.
  await api('/api/operations/demo-replies', example.staff_token, {}).catch(() => null);
  return session;
}
export function roleLink(session: DemoSession, role: Role) {
  if (role === 'driver') return driverLink(session.driver);
  if (role === 'customer') return customerLink(session.customer);
  return `${window.location.origin}/operations#${encodeURIComponent(session.staff)}`;
}
