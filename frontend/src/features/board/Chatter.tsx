import type { Fact, Message } from '../../types/delivery';
import { sourceTime } from '../../lib/api';

const sourceLabels: Record<string, string> = {
  customer: 'customer link',
  whatsapp: 'WhatsApp, pasted',
  sms: 'SMS, pasted',
  staff: 'staff note',
};

/** Reply text with each suggestion's quote highlighted; used lines turn green. */
export function MessageText({
  message,
  facts,
  lit,
  onLight,
}: {
  message: Message;
  facts: Fact[];
  lit: string | null;
  onLight: (id: string | null) => void;
}) {
  const ranges = facts
    .filter((f) => f.message_id === message.id && f.kind !== 'question' && f.quote)
    .filter((f) => ['proposed', 'invalid', 'confirmed', 'rejected'].includes(f.state))
    .map((fact) => ({ fact, start: message.text.indexOf(fact.quote) }))
    .filter((r) => r.start >= 0)
    .sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const { fact, start } of ranges) {
    if (start < at) continue;
    if (start > at) parts.push(message.text.slice(at, start));
    parts.push(
      <mark
        key={fact.id}
        className={[
          lit === fact.id ? 'lit' : '',
          fact.state === 'confirmed' ? 'used' : '',
          fact.state === 'rejected' ? 'dropped' : '',
        ].join(' ')}
        onMouseEnter={() => onLight(fact.id)}
        onMouseLeave={() => onLight(null)}
      >
        {fact.quote}
      </mark>,
    );
    at = start + fact.quote.length;
  }
  if (at < message.text.length) parts.push(message.text.slice(at));
  return <p className="bubble">{parts}</p>;
}

export function ReplyItem({
  message,
  name,
  facts,
  lit,
  onLight,
  actions,
}: {
  message: Message;
  name: string;
  facts: Fact[];
  lit: string | null;
  onLight: (id: string | null) => void;
  actions?: React.ReactNode;
}) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .join('');
  return (
    <li className="msg">
      <span className="avatar avatar-lg">{message.source === 'customer' ? initials : 'ST'}</span>
      <div className="msg-body">
        <p className="msg-head">
          <b>{message.source === 'customer' ? name : 'Staff'}</b> ·{' '}
          {sourceLabels[message.source] || 'reply'} ·{' '}
          <time dateTime={message.received_at}>{sourceTime(message.received_at)}</time>
        </p>
        <MessageText message={message} facts={facts} lit={lit} onLight={onLight} />
        {['pending', 'processing'].includes(message.ai_state) && (
          <p className="msg-state" role="status">
            Reading this reply…
          </p>
        )}
        {actions}
      </div>
    </li>
  );
}
