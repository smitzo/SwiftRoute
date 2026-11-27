import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Copy, MessageSquarePlus, Send } from 'lucide-react';
import { api, clock, customerLink, errorText, sourceTime, windowLabel } from '../../lib/api';
import { newDraft, readLocal, writeLocal } from '../../lib/storage';
import type { Draft } from '../../lib/storage';
import type { Case, Delivery, Fact, Message } from '../../types/delivery';
import Empty from '../../components/Empty';
import Proposals from './Proposals';
import { FactReview, ManualFact } from './FactReview';
import { StaffWindows } from '../windows/WindowChoices';
import History from './History';
import { numberedFacts, segments } from './evidence';

type PasteDraft = Draft & { source: string; original_time: string };
const example =
  'cant pick calls till 3, in meetings. after 6 is better. tower B east gate, reception can take it if im not there';
const sourceLabels: Record<string, string> = {
  customer: 'Customer link',
  whatsapp: 'WhatsApp · pasted by staff',
  sms: 'SMS · pasted by staff',
  staff: 'Staff note',
};

function customerAsked(delivery: Delivery, facts: Fact[]) {
  const request = delivery.window_requests.find((w) => w.state === 'pending');
  if (request) return windowLabel(request.start_minute, request.end_minute);
  const window = [...facts]
    .reverse()
    .find((f) => f.kind === 'delivery_window' && ['proposed', 'invalid'].includes(f.state));
  return window?.value.label || '—';
}

function MessageText({
  message,
  numbered,
  lit,
  onLight,
}: {
  message: Message;
  numbered: Fact[];
  lit: string | null;
  onLight: (id: string | null) => void;
}) {
  return (
    <p className="message-text">
      {segments(message, numbered).map((s, i) =>
        s.fact ? (
          <mark
            key={i}
            className={lit === s.fact.id ? 'lit' : undefined}
            onMouseEnter={() => onLight(s.fact!.id)}
            onMouseLeave={() => onLight(null)}
          >
            {s.text}
            <sup>{s.number}</sup>
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </p>
  );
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
  const numbered = numberedFacts(data.facts);
  const factMessages = new Set(data.facts.map((f) => f.message_id));
  return (
    <div className="case-grid">
      <div className="case-main">
        <section className="panel case" aria-labelledby="case-heading">
          <div className="section-body">
            <div className="case-title">
              <div>
                <span className="label">
                  Delivery <span className="num">{d.reference}</span>
                </span>
                <h1 id="case-heading">
                  {d.customer_name} · {d.address}
                </h1>
                <p className="muted">
                  {d.neighborhood}, {d.driver.city}
                </p>
              </div>
              <div className="actions">
                {!open && <span className="chip chip-ok">Delivered</span>}
                <button className="btn btn-small" onClick={() => void copy()}>
                  <Copy size={14} />
                  {copied ? 'Link copied' : 'Copy customer link'}
                </button>
                <a
                  className="btn btn-ghost btn-small"
                  href={customerLink(data.customer_token)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ArrowUpRight size={14} />
                  Customer page
                </a>
              </div>
            </div>
            {showLink && (
              <label>
                Copy this link into your existing morning message
                <input
                  readOnly
                  value={customerLink(data.customer_token)}
                  onFocus={(e) => e.target.select()}
                />
              </label>
            )}
            <div className="case-meta">
              <div>
                <span className="label">Planned</span>
                <strong className="num">{windowLabel(d.planned_start, d.planned_end)}</strong>
              </div>
              <div>
                <span className="label">Accepted</span>
                <strong className="num">{windowLabel(d.accepted_start, d.accepted_end)}</strong>
              </div>
              <div>
                <span className="label">Customer asked</span>
                <strong className="num">{customerAsked(d, data.facts)}</strong>
              </div>
            </div>

            {!data.messages.length ? (
              <Empty title="Waiting for the customer’s reply">
                Share the customer link in the morning message, or add a reply from WhatsApp or SMS
                below.
              </Empty>
            ) : (
              <div className="thread">
                {data.messages.map((m) => (
                  <article className="message" key={m.id} aria-label="Original reply">
                    <div className="message-meta">
                      <span>{sourceLabels[m.source] || 'Reply'}</span>
                      <span>
                        <time dateTime={m.received_at}>{sourceTime(m.received_at)}</time>
                        {m.source !== 'customer' &&
                          (m.original_sent_at
                            ? ` · sent ${new Date(m.original_sent_at).toLocaleString()}`
                            : ' · original send time unknown')}
                      </span>
                    </div>
                    <MessageText message={m} numbered={numbered} lit={lit} onLight={setLit} />
                    {['pending', 'processing'].includes(m.ai_state) && (
                      <p className="message-state" role="status">
                        Reading this reply… proposals appear below when ready.
                      </p>
                    )}
                    {open && (
                      <div className="message-actions">
                        {m.retryable && (
                          <button
                            type="button"
                            className="btn btn-small"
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
                              type="button"
                              className="btn btn-ghost btn-small"
                              disabled={busy}
                              onClick={() => void messageAction(m.id, 'handled')}
                            >
                              Nothing to extract
                            </button>
                          )}
                        {m.handled_at && (
                          <span className="chip chip-plain">Handled · nothing to extract</span>
                        )}
                        {m.source !== 'customer' && !m.original_sent_at && (
                          <span className="inline-field">
                            <input
                              type="datetime-local"
                              aria-label="Original send time"
                              value={originalTimes[m.id] ?? ''}
                              disabled={busy}
                              onChange={(e) =>
                                setOriginalTimes({ ...originalTimes, [m.id]: e.target.value })
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-small"
                              disabled={busy || !originalTimes[m.id]}
                              onClick={() =>
                                void messageAction(m.id, 'original-time', {
                                  original_sent_at: new Date(originalTimes[m.id]).toISOString(),
                                })
                              }
                            >
                              Save send time
                            </button>
                          </span>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}

            {error && (
              <div className="notice notice-error" role="alert">
                {error}
              </div>
            )}

            {open && (
              <details className="paste-reply">
                <summary>
                  <MessageSquarePlus size={16} />
                  Add a reply from WhatsApp or SMS
                </summary>
                <form onSubmit={submit} className="paste-form">
                  <div className="form-grid">
                    <label>
                      Source
                      <select
                        value={draft.source}
                        disabled={busy}
                        onChange={(e) => edit({ source: e.target.value })}
                      >
                        <option value="whatsapp">WhatsApp</option>
                        <option value="sms">SMS</option>
                        <option value="staff">Staff note</option>
                      </select>
                    </label>
                    <label>
                      Original send time <small>optional, your local time</small>
                      <input
                        type="datetime-local"
                        value={draft.original_time}
                        disabled={busy}
                        onChange={(e) => edit({ original_time: e.target.value })}
                      />
                    </label>
                  </div>
                  <label>
                    Exact message
                    <textarea
                      rows={4}
                      required
                      maxLength={10000}
                      disabled={busy}
                      value={draft.text}
                      onChange={(e) => edit({ text: e.target.value })}
                      placeholder="Paste the reply as written, including any conditions"
                    />
                  </label>
                  <div className="actions">
                    <button
                      type="submit"
                      className="btn btn-primary btn-small"
                      disabled={busy || !draft.text.trim()}
                    >
                      <Send size={14} />
                      {busy ? 'Saving…' : 'Save reply'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-small"
                      disabled={busy}
                      onClick={() => edit({ text: example })}
                    >
                      Fill fictional example
                    </button>
                  </div>
                  <p className="fine-print">
                    Saved on this device as you type. The example fills the text only; reading it
                    uses the configured model.
                  </p>
                </form>
              </details>
            )}
          </div>
        </section>
        <Proposals
          facts={data.facts}
          messages={data.messages}
          shiftEnd={clock(d.driver.shift_end)}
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
          manualForm={
            open ? (
              <ManualFact messages={data.messages} base={base} token={token} onChanged={changed} />
            ) : undefined
          }
        />
        <History base={base} token={token} />
      </div>
      <aside className="case-side">
        {d.driver_note && (
          <section className="panel section-body">
            <span className="label">Driver sees · confirmed only</span>
            <p>{d.driver_note}</p>
          </section>
        )}
        <StaffWindows delivery={d} token={token} base={base} onChanged={changed} />
      </aside>
    </div>
  );
}
