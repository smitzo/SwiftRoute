import type { ReactNode } from 'react';
import type { Fact, FactKind } from '../../types/delivery';

export const factLabels: Record<FactKind, string> = {
  delivery_window: 'Delivery time',
  call_availability: 'Calls',
  entrance: 'Entrance',
  receiver: 'Receiver',
  contact_preference: 'Contact',
  question: 'Question',
};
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
]);

/** The single most important problem, in a sentence. */
export function problemOf(fact: Fact): { text: string; blocking: boolean } | null {
  const flag = fact.flags.find((f) => blockingFlags.has(f)) ?? fact.flags[0];
  if (!flag) return null;
  return { text: problems[flag] || flag.replaceAll('_', ' '), blocking: blockingFlags.has(flag) };
}

/** Open facts for staff to check. Delivery times are handled by the time card. */
export function openFacts(facts: Fact[]) {
  return facts.filter(
    (f) => f.kind !== 'delivery_window' && ['proposed', 'invalid'].includes(f.state),
  );
}

export default function Proposals({
  facts,
  lit,
  onLight,
  renderActions,
}: {
  facts: Fact[];
  lit: string | null;
  onLight: (id: string | null) => void;
  renderActions?: (fact: Fact) => ReactNode;
}) {
  const open = openFacts(facts);
  if (!open.length) return null;
  return (
    <section className="case-section" aria-labelledby="check-heading">
      <h2 id="check-heading" className="label">
        To check · {open.length}
      </h2>
      <ul className="checks">
        {open.map((f) => {
          const problem = problemOf(f);
          return (
            <li
              key={f.id}
              className={`check ${lit === f.id ? 'lit' : ''}`}
              onMouseEnter={() => onLight(f.id)}
              onMouseLeave={() => onLight(null)}
            >
              <div className="check-text">
                <span className="check-kind">{factLabels[f.kind]}</span>
                <strong>{f.value.label}</strong>
                {f.kind !== 'question' && <q>{f.quote}</q>}
                {problem && (
                  <span className={problem.blocking ? 'problem bad' : 'problem'}>
                    {problem.text}
                  </span>
                )}
              </div>
              {renderActions?.(f)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
