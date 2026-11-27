import { useCallback, useEffect, useState } from 'react';
import ReplyBox from './ReplyBox';
import type { Case, CaseEvent, Fact, Message } from '../../types/delivery';
import { api, customerLink, sourceTime } from '../../lib/api';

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

type TeamReplyView = {
  id: string;
  message_id: string | null;
  text: string;
  origin: string;
  follow_up?: boolean;
  sent_at: string;
};

const eventLabels: Record<string, string> = {
  reply_drafted: 'AI drafted a reply for staff to check',
  reply_received: 'Reply received',
  interpretation_proposed: 'Suggestions ready',
  interpretation_unavailable: 'Automatic reading unavailable; reply kept for you',
  interpretation_retry_requested: 'Asked to read the reply again',
  windows_offered: 'Times offered to the customer',
  window_requested: 'Customer chose a time',
  window_decided: 'Time decision recorded',
  delivery_completed: 'Delivered',
  manual_fact_proposed: 'Staff added a suggestion',
  fact_reviewed: 'Suggestion reviewed',
  message_handled: 'Reply marked: nothing to note',
  original_time_recorded: 'Send time recorded',
  note_line_added: 'Line added to the driver’s note',
  note_line_removed: 'Line removed from the driver’s note',
  order_changed: 'Stop order changed',
};

function eventDetail(e: CaseEvent) {
  const p = e.payload as Record<string, string | undefined>;
  if (e.kind === 'fact_reviewed') return p.action === 'confirm' ? 'Added to the note' : p.action;
  if (e.kind === 'window_decided')
    return p.action === 'accept' ? 'Accepted' : 'Kept the current time';
  if (e.kind === 'note_line_added' || e.kind === 'note_line_removed') return p.text;
  if (e.kind === 'delivery_completed')
    return p.evidence || (p.recorded_by === 'driver' ? 'By the driver' : '');
  return '';
}

type PasteDraft = { text: string; source: string; sent: string; submission_id: string };
const fresh = (): PasteDraft => ({
  text: '',
  source: 'whatsapp',
  sent: '',
  submission_id: crypto.randomUUID(),
});

/** Replies and the activity log, newest last, with the few tools staff need. */
export function Chatter({
  data,
  base,
  token,
  lit,
  onLight,
  busy,
  post,
  aiOn = false,
}: {
  aiOn?: boolean;
  data: Case;
  base: string;
  token: string;
  lit: string | null;
  onLight: (id: string | null) => void;
  busy: boolean;
  post: (path: string, body?: object) => Promise<boolean>;
}) {
  const [events, setEvents] = useState<CaseEvent[]>([]);
  const [tool, setTool] = useState<'paste' | null>(null);
  const [draft, setDraft] = useState<PasteDraft>(fresh);
  const [copied, setCopied] = useState('');
  const [sentTimes, setSentTimes] = useState<Record<string, string>>({});
  const [replies, setReplies] = useState<TeamReplyView[]>([]);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const loadReplies = useCallback(async () => {
    try {
      setReplies(await api<TeamReplyView[]>(`${base}/replies`, token));
    } catch {
      /* Replies are shown again on the next refresh. */
    }
  }, [base, token]);
  useEffect(() => {
    void loadReplies();
  }, [loadReplies, data.messages.length]);
  const d = data.delivery;
  const open = d.status !== 'delivered';
  const stamp = data.messages.length + data.facts.length + (d.note_lines?.length ?? 0);
  useEffect(() => {
    api<CaseEvent[]>(`${base}/history`, token)
      .then(setEvents)
      .catch(() => {});
  }, [base, token, stamp, d.status, d.accepted_start, d.offered_windows.length]);
  const factMessages = new Set(data.facts.map((f) => f.message_id));
  // Run-wide events (example created, route reordered) are not about this delivery.
  const timeline: {
    at: string;
    message?: Message;
    event?: CaseEvent;
    reply?: TeamReplyView;
  }[] = [
    ...data.messages.map((m) => ({ at: m.received_at, message: m })),
    ...replies.map((r) => ({ at: r.sent_at, reply: r })),
    ...events
      .filter(
        (e) =>
          !['example_created', 'order_changed', 'reply_received', 'reply_sent'].includes(e.kind),
      )
      .map((e) => ({ at: e.created_at, event: e })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  async function copy() {
    const link = customerLink(data.customer_token);
    try {
      await navigator.clipboard.writeText(link);
      setCopied('Link copied');
    } catch {
      setCopied(link);
    }
  }
  return (
    <aside className="chatter" aria-label="Messages and activity">
      {open && (
        <div className="actions">
          <button
            className={`btn btn-small ${tool === 'paste' ? 'btn-toggle' : ''}`}
            aria-pressed={tool === 'paste'}
            onClick={() => setTool(tool === 'paste' ? null : 'paste')}
          >
            Paste a reply
          </button>
          <button className="btn btn-small" onClick={() => void copy()}>
            Copy customer link
          </button>
          <a
            className="btn btn-ghost btn-small"
            href={customerLink(data.customer_token)}
            target="_blank"
            rel="noreferrer"
          >
            Customer page ↗
          </a>
        </div>
      )}
      {copied && (
        <input
          className="copy-field"
          readOnly
          value={copied}
          aria-label="Customer link"
          onFocus={(e) => e.target.select()}
        />
      )}
      {tool === 'paste' && (
        <form
          className="paste"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await post('/messages', {
              text: draft.text,
              submission_id: draft.submission_id,
              source: draft.source,
              original_sent_at: draft.sent ? new Date(draft.sent).toISOString() : null,
            });
            if (ok) {
              setDraft(fresh());
              setTool(null);
            }
          }}
        >
          <div className="form-grid">
            <label>
              From
              <select
                value={draft.source}
                onChange={(e) => setDraft({ ...draft, source: e.target.value })}
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS</option>
                <option value="staff">Phone call note</option>
              </select>
            </label>
            <label>
              Sent at <small>optional</small>
              <input
                type="datetime-local"
                value={draft.sent}
                onChange={(e) => setDraft({ ...draft, sent: e.target.value })}
              />
            </label>
          </div>
          <label>
            Message, exactly as written
            <textarea
              rows={3}
              required
              maxLength={10000}
              value={draft.text}
              onChange={(e) =>
                setDraft({ ...draft, text: e.target.value, submission_id: crypto.randomUUID() })
              }
            />
          </label>
          <div className="actions">
            <button className="btn btn-primary btn-small" disabled={busy || !draft.text.trim()}>
              Save reply
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => setTool(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {!timeline.length && (
        <p className="muted">No reply yet. The customer has a link in this morning’s message.</p>
      )}
      <ol className="msgs">
        {timeline.map((item) =>
          item.message ? (
            <ReplyItem
              key={item.message.id}
              message={item.message}
              name={d.customer_name}
              facts={data.facts}
              lit={lit}
              onLight={onLight}
              actions={
                open ? (
                  <>
                    <span className="msg-actions">
                      {item.message.source === 'customer' && replyTo !== item.message.id && (
                        <button
                          className="text-button"
                          onClick={() => setReplyTo(item.message!.id)}
                        >
                          Reply
                        </button>
                      )}
                      {item.message.retryable && (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => void post(`/messages/${item.message!.id}/retry`)}
                        >
                          Read again
                        </button>
                      )}
                      {!item.message.handled_at &&
                        !factMessages.has(item.message.id) &&
                        !['pending', 'processing'].includes(item.message.ai_state) && (
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() => void post(`/messages/${item.message!.id}/handled`)}
                          >
                            Nothing to note
                          </button>
                        )}
                      {item.message.source !== 'customer' && !item.message.original_sent_at && (
                        <span className="inline-field">
                          <input
                            type="datetime-local"
                            aria-label="When the customer sent it"
                            value={sentTimes[item.message.id] ?? ''}
                            onChange={(e) =>
                              setSentTimes({ ...sentTimes, [item.message!.id]: e.target.value })
                            }
                          />
                          <button
                            className="btn btn-small"
                            disabled={busy || !sentTimes[item.message.id]}
                            onClick={() =>
                              void post(`/messages/${item.message!.id}/original-time`, {
                                original_sent_at: new Date(
                                  sentTimes[item.message!.id],
                                ).toISOString(),
                              })
                            }
                          >
                            Save sent time
                          </button>
                        </span>
                      )}
                    </span>
                    {replyTo === item.message.id && (
                      <ReplyBox
                        base={base}
                        token={token}
                        messageId={item.message.id}
                        aiOn={aiOn}
                        onSent={loadReplies}
                        onClose={() => setReplyTo(null)}
                      />
                    )}
                  </>
                ) : null
              }
            />
          ) : item.reply ? (
            <li key={item.reply.id} className="msg team">
              <span className="avatar avatar-lg">SR</span>
              <div className="msg-body">
                <p className="msg-head">
                  <b>SwiftRoute team</b> ·{' '}
                  {item.reply.origin === 'staff'
                    ? 'written by staff'
                    : item.reply.origin === 'ai_edited'
                      ? 'AI draft, edited'
                      : 'AI draft, approved'}
                  {item.reply.follow_up && ' · follow-up needed'} ·{' '}
                  <time dateTime={item.reply.sent_at}>{sourceTime(item.reply.sent_at)}</time>
                </p>
                <p className="bubble">{item.reply.text}</p>
              </div>
            </li>
          ) : (
            <li key={item.event!.id} className="log">
              <time className="num" dateTime={item.event!.created_at}>
                {sourceTime(item.event!.created_at)}
              </time>{' '}
              {eventLabels[item.event!.kind] || 'Record updated'}
              {eventDetail(item.event!) && <span> · {eventDetail(item.event!)}</span>}
            </li>
          ),
        )}
      </ol>
    </aside>
  );
}
