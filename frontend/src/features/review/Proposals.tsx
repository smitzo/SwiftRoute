import type { ReactNode } from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { clock } from '../../lib/api';
import type { Fact, FactKind, Message } from '../../types/delivery';
import Empty from '../../components/Empty';
import { numberedFacts } from './evidence';

export const factLabels: Record<FactKind, string> = {
  delivery_window: 'Delivery time',
  call_availability: 'Calls',
  entrance: 'Entrance',
  receiver: 'Receiver',
  contact_preference: 'Contact',
  question: 'Open question',
};
const flagLabels: Record<string, string> = {
  unsupported_quote: 'Quote not found in the reply',
  outside_shift: 'Outside the driver’s shift',
  unbounded_window: 'No end time',
  invalid_time: 'End is before start',
  missing_original_time: 'Needs the original send time',
  different_service_date: 'Different delivery day',
  invalid_date: 'Unreadable date',
  negation_mismatch: 'Check whether calls are allowed or not',
  missing_receiver_condition: 'Condition missing',
  unsupported_signature: 'Signing was not mentioned',
  unsupported_contact_preference: 'Contact preference not in the reply',
  ambiguous_time: 'Could be AM or PM',
  needs_clarification: 'Unclear',
  conflicts_with_confirmed: 'Differs from a confirmed fact',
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
const modeLabels: Record<string, string> = {
  unavailable_before: 'no calls before',
  unavailable_after: 'no calls after',
  unavailable_between: 'no calls between',
  available_before: 'calls before',
  available_after: 'calls after',
  available_between: 'calls between',
};

export function FactDetails({ fact }: { fact: Fact }) {
  const v = fact.value;
  const times = [v.start_minute, v.end_minute]
    .map((m) => (m == null ? null : clock(m)))
    .filter(Boolean)
    .join('–');
  const detail = [v.mode && modeLabels[v.mode], times, v.service_date].filter(Boolean).join(' · ');
  return (
    <>
      <strong className="fact-label">{v.label}</strong>
      {detail && <span className="fact-detail num">{detail}</span>}
      {v.condition && <span className="fact-detail">Only if: {v.condition}</span>}
      {fact.kind === 'receiver' && (
        <span className="fact-detail">Receiving only. This does not allow signing.</span>
      )}
    </>
  );
}

function FlagChips({ flags, shiftEnd }: { flags: string[]; shiftEnd: string }) {
  const shown = flags.filter((f) => f !== 'needs_clarification' || flags.length === 1);
  if (!shown.length) return null;
  return (
    <span className="fact-flags">
      {shown.map((flag) => (
        <span className={`chip ${blockingFlags.has(flag) ? 'chip-bad' : 'chip-warn'}`} key={flag}>
          {flag === 'outside_shift'
            ? `Outside shift · ends ${shiftEnd}`
            : flagLabels[flag] || flag.replaceAll('_', ' ')}
        </span>
      ))}
    </span>
  );
}

export default function Proposals({
  facts,
  messages,
  shiftEnd,
  lit,
  onLight,
  renderActions,
  manualForm,
}: {
  facts: Fact[];
  messages: Message[];
  shiftEnd: string;
  lit: string | null;
  onLight: (id: string | null) => void;
  renderActions?: (fact: Fact) => ReactNode;
  manualForm?: ReactNode;
}) {
  const numbered = numberedFacts(facts);
  const questions = facts.filter((f) => f.kind === 'question' && f.state === 'proposed');
  const earlier = facts.filter((f) => ['rejected', 'superseded'].includes(f.state));
  const open = numbered.filter((f) => f.state !== 'confirmed').length;
  const manual = messages.filter((m) => m.ai_state === 'manual' && !m.handled_at);
  return (
    <section className="panel proposals-panel" aria-labelledby="proposals-heading">
      <div className="panel-heading">
        <h2 id="proposals-heading">Proposed from the replies</h2>
        <span className="counter">
          {open ? `${open} to review` : numbered.length ? 'All reviewed' : ''}
        </span>
      </div>
      <div className="section-body">
        {manual.length > 0 && (
          <div className="notice notice-warning" role="status">
            <TriangleAlert size={16} />
            <div>
              <strong>Read this reply yourself</strong>
              <p>
                {manual[manual.length - 1].ai_detail ||
                  'Automatic reading was unavailable. The original reply is saved.'}{' '}
                Add facts below with a quote from the reply, or retry reading it.
              </p>
            </div>
          </div>
        )}
        {!numbered.length && !questions.length && (
          <Empty title={messages.length ? 'Nothing proposed yet' : 'No replies yet'}>
            {messages.length
              ? 'Proposals appear here once a reply has been read. Each one quotes the reply exactly.'
              : 'One reply can hold several instructions. Each becomes its own proposal to review.'}
          </Empty>
        )}
        {numbered.length > 0 && (
          <ol className="facts">
            {numbered.map((f, i) => (
              <li
                key={f.id}
                className={`fact ${lit === f.id ? 'lit' : ''} ${f.state === 'invalid' ? 'invalid' : ''}`}
                onMouseEnter={() => onLight(f.id)}
                onMouseLeave={() => onLight(null)}
                onFocus={() => onLight(f.id)}
                onBlur={() => onLight(null)}
              >
                <span className="fact-n num">{i + 1}</span>
                <span className="fact-kind">{factLabels[f.kind]}</span>
                <div className="fact-value">
                  <FactDetails fact={f} />
                  <q>{f.quote}</q>
                  <FlagChips flags={f.flags} shiftEnd={shiftEnd} />
                  {f.origin === 'manual' && <span className="fact-detail">Added by staff</span>}
                </div>
                {f.state === 'confirmed' ? (
                  <span className="fact-confirmed">
                    <Check size={14} />
                    Confirmed
                  </span>
                ) : (
                  renderActions?.(f)
                )}
              </li>
            ))}
          </ol>
        )}
        {questions.map((q) => (
          <div className="question" key={q.id}>
            <span className="chip chip-plain">Open</span>
            <p>{q.value.label}</p>
            {renderActions?.(q)}
          </div>
        ))}
        {manualForm}
        {earlier.length > 0 && (
          <details className="earlier">
            <summary>Earlier decisions · {earlier.length}</summary>
            <ul>
              {earlier.map((f) => (
                <li key={f.id}>
                  <span className="chip chip-plain">
                    {f.state === 'rejected' ? 'Rejected' : 'Replaced'}
                  </span>
                  {factLabels[f.kind]} · {f.value.label}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
