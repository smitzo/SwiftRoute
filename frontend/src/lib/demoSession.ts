import { readLocal, writeLocal } from './storage';
import { customerLink, driverLink } from './api';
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
export function clearSession() {
  writeLocal(KEY, null);
}

export const roleLabels: Record<Role, string> = {
  dispatcher: 'Dispatcher',
  driver: 'Driver',
  customer: 'Customer',
};
export function roleLink(session: DemoSession, role: Role) {
  if (role === 'driver') return driverLink(session.driver);
  if (role === 'customer') return customerLink(session.customer);
  return `${window.location.origin}/operations#${encodeURIComponent(session.staff)}`;
}
