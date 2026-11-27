import type { ReactNode } from 'react';
import { CheckCircle2, Quote, Sparkles, TriangleAlert } from 'lucide-react';
import { windowLabel } from '../../lib/api';
import type { Fact, FactKind, Message } from '../../types/delivery';
import Empty from '../../components/Empty';

export const factLabels: Record<FactKind, string> = {
  delivery_window: 'Delivery availability',
  call_availability: 'Call availability',
  entrance: 'Entrance instructions',
  receiver: 'Permitted receiver',
  contact_preference: 'Contact preference',
  question: 'Open question',
};
const flags: Record<string, string> = {
  unsupported_quote: 'Evidence does not match the reply',
  outside_shift: 'Outside driver shift',
  unbounded_window: 'Needs an exact start and end',
  invalid_time: 'Invalid time range',
  missing_original_time: 'Original time needed for a relative date',
  different_service_date: 'Different delivery date',
  invalid_date: 'Invalid date',
  negation_mismatch: 'Check availability direction',
  missing_receiver_condition: 'Receiver permission has a condition',
  unsupported_signature: 'Signing was not authorized',
  unsupported_contact_preference: 'Contact preference needs evidence',
  needs_clarification: 'Needs clarification',
  conflicts_with_confirmed: 'Differs from confirmed information',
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
]);

export function FactDetails({ fact }: { fact: Fact }) {
  const v = fact.value;
  return (
    <>
      <p className="fact-value">{v.label}</p>
      {(v.start_minute != null || v.end_minute != null) && (
        <p className="fact-detail">
          {v.mode ? v.mode.replaceAll('_', ' ') + ' · ' : ''}
          {v.start_minute == null
            ? `until ${windowLabel(v.end_minute ?? null, null).replace(' onward', '')}`
            : windowLabel(v.start_minute, v.end_minute ?? null)}
          {v.service_date ? ` · ${v.service_date}` : ''}
        </p>
      )}
      {v.receiver && <p className="fact-detail">Receiver: {v.receiver}</p>}
      {v.condition && <p className="fact-condition">Only under this condition: {v.condition}</p>}
    </>
  );
}

export default function Proposals({
  facts,
  messages,
  renderActions,
  manualForm,
}: {
  facts: Fact[];
  messages: Message[];
  renderActions?: (fact: Fact) => ReactNode;
  manualForm?: ReactNode;
}) {
  const pending = facts.filter((f) => f.state === 'proposed' || f.state === 'invalid');
  const confirmed = facts.filter((f) => f.state === 'confirmed');
  const manual = messages.filter((m) => m.ai_state === 'manual');
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">REVIEW BEFORE USE</span>
          <h2>
            <Sparkles size={17} />
            Proposed facts
          </h2>
        </div>
        <span className="counter">{pending.length}</span>
      </div>
      <div className="proposal-intro">
        Each proposal stays out of the driver’s instructions until you confirm it. Compare the value
        with its original words, including conditions.
      </div>
      {manual.length > 0 && (
        <div className="manual-notice notice notice-warning">
          <TriangleAlert size={17} />
          <div>
            <strong>Manual review needed</strong>
            <p>
              {manual[manual.length - 1].ai_detail ||
                'Automatic interpretation was unavailable. The original replies are saved.'}
            </p>
            <span>
              Read the reply and add a quoted fact below. No AI result has been substituted.
            </span>
          </div>
        </div>
      )}
      {!pending.length && !confirmed.length && (
        <Empty title={messages.length ? 'No proposed facts yet' : 'Start with a customer reply'}>
          {messages.length
            ? 'Use the original conversation to create a fact when interpretation is unavailable or the reply has no actionable details.'
            : 'A natural reply can contain several separate instructions. Review each one on its own.'}
        </Empty>
      )}
      <div className="proposals">
        {pending.map((f) => (
          <article
            className={`fact-card ${f.kind === 'question' ? 'question-card' : ''}`}
            key={f.id}
          >
            <div className="fact-top">
              <strong>{factLabels[f.kind]}</strong>
              <span className="badge">
                {f.origin === 'manual' ? 'Staff proposal' : 'OpenAI proposal'}
              </span>
            </div>
            <FactDetails fact={f} />
            <blockquote>
              <Quote size={14} />
              <span>{f.quote}</span>
            </blockquote>
            {f.flags.length > 0 && (
              <div className="fact-flags">
                {f.flags.map((flag) => (
                  <span className="badge badge-pending" key={flag}>
                    {flags[flag] || flag.replaceAll('_', ' ')}
                  </span>
                ))}
              </div>
            )}
            {renderActions?.(f)}
          </article>
        ))}
      </div>
      {confirmed.length > 0 && (
        <div className="confirmed-facts">
          <h3>
            <CheckCircle2 size={16} />
            Confirmed facts
          </h3>
          {confirmed.map((f) => (
            <div className="confirmed-fact" key={f.id}>
              <strong>{factLabels[f.kind]}</strong>
              <FactDetails fact={f} />
            </div>
          ))}
        </div>
      )}
      {manualForm}
      {facts.some((f) => ['rejected', 'superseded'].includes(f.state)) && (
        <details className="past-facts">
          <summary>Earlier decisions</summary>
          {facts
            .filter((f) => ['rejected', 'superseded'].includes(f.state))
            .map((f) => (
              <p key={f.id}>
                <span className="badge">{f.state}</span> {factLabels[f.kind]} · {f.value.label}
              </p>
            ))}
        </details>
      )}
    </section>
  );
}
