import type { Delivery, Stage } from '../../types/delivery';

export const STAGES: { id: Stage; label: string }[] = [
  { id: 'no_reply', label: 'No reply' },
  { id: 'to_approve', label: 'To approve' },
  { id: 'waiting_customer', label: 'Waiting for customer' },
  { id: 'ready', label: 'Ready' },
  { id: 'delivered', label: 'Delivered' },
];
export const stageLabel = (id?: Stage) => STAGES.find((s) => s.id === id)?.label ?? '';
export const stageOf = (d: Delivery): Stage =>
  d.stage ?? (d.status === 'delivered' ? 'delivered' : d.pending ? 'to_approve' : 'ready');

/** Short tags that say why a card sits where it does. */
export function tagsOf(d: Delivery): { text: string; tone?: 'warn' | 'ok' | 'bad' }[] {
  const tags: { text: string; tone?: 'warn' | 'ok' | 'bad' }[] = [];
  if (d.late) tags.push({ text: 'Running late', tone: 'bad' });
  const stage = stageOf(d);
  if (d.window_requests.some((w) => w.state === 'pending'))
    tags.push({ text: 'Customer chose a time', tone: 'warn' });
  else if (stage === 'to_approve') tags.push({ text: 'New reply', tone: 'warn' });
  if (stage === 'waiting_customer') tags.push({ text: 'Times offered' });
  if (d.planned_start !== d.accepted_start && d.accepted_start !== null && stage !== 'delivered')
    tags.push({ text: 'Time changed', tone: 'ok' });
  return tags;
}
