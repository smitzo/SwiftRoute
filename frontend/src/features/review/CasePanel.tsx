import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { api, customerLink, errorText, sourceTime, windowLabel } from '../../lib/api';
import { newDraft, readLocal, writeLocal } from '../../lib/storage';
import type { Draft } from '../../lib/storage';
import type { Case, Fact, Message } from '../../types/delivery';
import Empty from '../../components/Empty';
import Proposals from './Proposals';
import { FactReview, ManualFact } from './FactReview';
import { TimeDecision } from '../windows/WindowChoices';
import History from './History';
import DriverSees from './DriverSees';

type PasteDraft = Draft & { source: string; original_time: string };
type Tool = 'paste' | 'fact' | 'history' | null;
const example =
  'cant pick calls till 3, in meetings. after 6 is better. tower B east gate, reception can take it if im not there';
const sourceLabels: Record<string, string> = {
  customer: 'Customer link',
  whatsapp: 'WhatsApp, pasted',
  sms: 'SMS, pasted',
  staff: 'Staff note',
};

/** Reply text with each open or confirmed fact's quote highlighted. */
function MessageText({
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
    .filter(
      (f) =>
        f.message_id === message.id &&
        f.kind !== 'question' &&
        ['proposed', 'invalid', 'confirmed'].includes(f.state),
    )
    .map((fact) => ({ fact, start: message.text.indexOf(fact.quote) }))
    .filter((r) => r.fact.quote && r.start >= 0)
    .sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const { fact, start } of ranges) {
    if (start < at) continue;
    if (start > at) parts.push(message.text.slice(at, start));
    parts.push(
      <mark
        key={fact.id}
        className={`${lit === fact.id ? 'lit' : ''} ${fact.state === 'confirmed' ? 'done' : ''}`}
        onMouseEnter={() => onLight(fact.id)}
        onMouseLeave={() => onLight(null)}
      >
        {fact.quote}
      </mark>,
    );
    at = start + fact.quote.length;
  }
  if (at < message.text.length) parts.push(message.text.slice(at));
  return <p className="message-text">{parts}</p>;
}

export default function CasePanel({
  token,
  deliveryId,
  onChanged,
}: {
  token: string;
  deliveryId: string;
  onChanged: () => Promise<void>;
}) {
  const key = `swiftroute:paste:${token}:${deliveryId}`;
  const [data, setData] = useState<Case | null>(null);
  const [draft, setDraft] = useState<PasteDraft>(() =>
    readLocal(key, { ...newDraft(), source: 'whatsapp', original_time: '' }),
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [originalTimes, setOriginalTimes] = useState<Record<string, string>>({});
  const base = `/api/operations/deliveries/${deliveryId}`;
  const refresh = useCallback(async () => {
    try {
      setData(await api<Case>(`${base}/case`, token));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [base, token]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void refresh();
    }, 7000);
    return () => clearInterval(timer);
  }, [refresh]);
  const changed = async () => {
    await refresh();
    await onChanged();
  };
  function edit(patch: Partial<PasteDraft>) {
    const next = { ...draft, ...patch, submission_id: crypto.randomUUID() };
    setDraft(next);
    writeLocal(key, next);
  }
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`${base}/messages`, token, {
        text: draft.text,
        submission_id: draft.submission_id,
        source: draft.source,
        original_sent_at: draft.original_time ? new Date(draft.original_time).toISOString() : null,
      });
      const blank = { ...newDraft(), source: draft.source, original_time: '' };
      setDraft(blank);
      writeLocal(key, blank);
      setTool(null);
      await changed();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function messageAction(
    messageId: string,
    action: 'handled' | 'retry' | 'original-time',
    body: object = {},
  ) {
    setBusy(true);
    setError('');
    try {
      await api(`${base}/messages/${messageId}/${action}`, token, body);
      await changed();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(customerLink(data.customer_token));
      setCopied(true);
    } catch {
      setShowLink(true);
    }
  }
  if (!data)
    return (
      <div className="panel section-body">
        {error ? (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        ) : (
          <p className="muted">Opening the original conversation…</p>
        )}
      </div>
    );
  const d = data.delivery;
  const open = d.status !== 'delivered';
  const factMessages = new Set(data.facts.map((f) => f.message_id));
  const manual = data.messages.some((m) => m.ai_state === 'manual' && !m.handled_at);
  const asked = d.window_requests.find((w) => w.state === 'pending');
  const toggle = (next: Tool) => setTool(tool === next ? null : next);
  return (
    <article className="panel case" aria-labelledby="case-heading">
      <header className="case-head">
        <div>
          <h1 id="case-heading">{d.customer_name}</h1>
          <p className="muted">
            <span className="num">{d.reference}</span> · {d.address}, {d.neighborhood}
          </p>
          <p className="case-when">
            {open ? 'Delivering' : 'Delivered'}{' '}
            <strong className="num">{windowLabel(d.accepted_start, d.accepted_end)}</strong>
            {asked && (
              <span className="muted">
                {' '}
                · customer chose{' '}
                <span className="num">{windowLabel(asked.start_minute, asked.end_minute)}</span>
              </span>
            )}
          </p>
        </div>
        <a
          className="btn btn-ghost btn-small"
          href={customerLink(data.customer_token)}
          target="_blank"
          rel="noreferrer"
        >
          Customer page
          <ArrowUpRight size={14} />
        </a>
      </header>

      <section className="case-section" aria-label="Customer replies">
        {!data.messages.length ? (
          <Empty title="No reply yet">
            The customer can reply from their page. Use More → Paste a reply for WhatsApp or SMS.
          </Empty>
        ) : (
          data.messages.map((m) => (
            <div className="message" key={m.id}>
              <div className="message-meta">
                <span>{sourceLabels[m.source] || 'Reply'}</span>
                <time dateTime={m.received_at}>{sourceTime(m.received_at)}</time>
              </div>
              <MessageText message={m} facts={data.facts} lit={lit} onLight={setLit} />
              {['pending', 'processing'].includes(m.ai_state) && (
                <p className="message-state" role="status">
                  Reading this reply…
                </p>
              )}
              {open && (
                <div className="message-actions">
                  {m.retryable && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => void messageAction(m.id, 'retry')}
                    >
                      Read again
                    </button>
                  )}
                  {!m.handled_at &&
                    !factMessages.has(m.id) &&
                    !['pending', 'processing'].includes(m.ai_state) && (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => void messageAction(m.id, 'handled')}
                      >
                        Nothing to note
                      </button>
                    )}
                  {m.source !== 'customer' && !m.original_sent_at && (
                    <span className="inline-field">
                      <input
                        type="datetime-local"
                        aria-label="When the customer sent it"
                        value={originalTimes[m.id] ?? ''}
                        disabled={busy}
                        onChange={(e) =>
                          setOriginalTimes({ ...originalTimes, [m.id]: e.target.value })
                        }
                      />
                      <button
                        className="btn btn-small"
                        disabled={busy || !originalTimes[m.id]}
                        onClick={() =>
                          void messageAction(m.id, 'original-time', {
                            original_sent_at: new Date(originalTimes[m.id]).toISOString(),
                          })
                        }
                      >
                        Save sent time
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
        {open && manual && (
          <p className="manual-hint">
            Auto-reading is off for this reply.{' '}
            <button className="text-button" onClick={() => setTool('fact')}>
              Add what it says
            </button>
          </p>
        )}
      </section>

      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}

      <Proposals
        facts={data.facts}
        lit={lit}
        onLight={setLit}
        renderActions={
          open
            ? (fact) => (
                <FactReview
                  key={fact.id}
                  fact={fact}
                  base={base}
                  token={token}
                  onChanged={changed}
                />
              )
            : undefined
        }
      />
      <TimeDecision delivery={d} facts={data.facts} token={token} base={base} onChanged={changed} />
      <DriverSees delivery={d} facts={data.facts} />

      <footer className="case-more">
        <div className="actions" role="group" aria-label="More">
          {open && (
            <button
              className={`btn btn-ghost btn-small ${tool === 'paste' ? 'on' : ''}`}
              aria-expanded={tool === 'paste'}
              onClick={() => toggle('paste')}
            >
              Paste a reply
            </button>
          )}
          {open && data.messages.length > 0 && (
            <button
              className={`btn btn-ghost btn-small ${tool === 'fact' ? 'on' : ''}`}
              aria-expanded={tool === 'fact'}
              onClick={() => toggle('fact')}
            >
              Add a fact
            </button>
          )}
          <button className="btn btn-ghost btn-small" onClick={() => void copy()}>
            {copied ? 'Link copied' : 'Copy customer link'}
          </button>
          <button
            className={`btn btn-ghost btn-small ${tool === 'history' ? 'on' : ''}`}
            aria-expanded={tool === 'history'}
            onClick={() => toggle('history')}
          >
            History
          </button>
        </div>
        {showLink && (
          <label>
            Copy this link into the customer’s morning message
            <input
              readOnly
              value={customerLink(data.customer_token)}
              onFocus={(e) => e.target.select()}
            />
          </label>
        )}
        {tool === 'paste' && (
          <form onSubmit={submit} className="tool">
            <div className="form-grid">
              <label>
                From
                <select
                  value={draft.source}
                  disabled={busy}
                  onChange={(e) => edit({ source: e.target.value })}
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
                  value={draft.original_time}
                  disabled={busy}
                  onChange={(e) => edit({ original_time: e.target.value })}
                />
              </label>
            </div>
            <label>
              Message, exactly as written
              <textarea
                rows={3}
                required
                maxLength={10000}
                disabled={busy}
                value={draft.text}
                onChange={(e) => edit({ text: e.target.value })}
              />
            </label>
            <div className="actions">
              <button
                type="submit"
                className="btn btn-primary btn-small"
                disabled={busy || !draft.text.trim()}
              >
                {busy ? 'Saving…' : 'Save reply'}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => edit({ text: example })}
              >
                Use the example reply
              </button>
            </div>
          </form>
        )}
        {tool === 'fact' && (
          <div className="tool">
            <ManualFact messages={data.messages} base={base} token={token} onChanged={changed} />
          </div>
        )}
        {tool === 'history' && (
          <div className="tool">
            <History base={base} token={token} />
          </div>
        )}
      </footer>
    </article>
  );
}
