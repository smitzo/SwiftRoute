import type { Fact } from '../../types/delivery';

const problems: Record<string, string> = {
  unsupported_quote: 'These words are not in the reply.',
  outside_shift: 'Outside the driver’s shift.',
  unbounded_window: 'No exact time given.',
  invalid_time: 'The end is before the start.',
  missing_original_time: 'Says “today/tomorrow” but the send time is unknown.',
  different_service_date: 'Refers to a different day.',
  invalid_date: 'The date can’t be read.',
  negation_mismatch: 'Check whether calls are allowed or not.',
  missing_receiver_condition: 'The customer’s condition is missing.',
  unsupported_signature: 'The reply doesn’t mention signing.',
  unsupported_contact_preference: 'The reply doesn’t say this.',
  ambiguous_time: 'Could mean AM or PM. Edit it to the right time.',
  unresolved_date: 'Mentions another day (“tomorrow”, “kal”) and the date is not settled.',
  conflicts_with_confirmed: 'Different from what was confirmed earlier.',
  needs_clarification: 'Not fully clear. Check the wording.',
};
export const blockingFlags = new Set([
  'unsupported_quote',
  'outside_shift',
  'unbounded_window',
  'invalid_time',
  'missing_original_time',
  'different_service_date',
  'invalid_date',
  'negation_mismatch',
  'missing_receiver_condition',
  'unsupported_signature',
  'unsupported_contact_preference',
  'ambiguous_time',
  'unresolved_date',
]);

/** The single most important problem, in a sentence. */
export function problemOf(fact: Pick<Fact, 'flags'>): { text: string; blocking: boolean } | null {
  const flag = fact.flags.find((f) => blockingFlags.has(f)) ?? fact.flags[0];
  if (!flag) return null;
  return { text: problems[flag] || flag.replaceAll('_', ' '), blocking: blockingFlags.has(flag) };
}
