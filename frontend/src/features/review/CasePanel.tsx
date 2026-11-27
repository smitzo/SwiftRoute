import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Copy, MessageSquarePlus, Send } from 'lucide-react';
import { api, customerLink, errorText, sourceTime, windowLabel } from '../../lib/api';
import { newDraft, readLocal, writeLocal } from '../../lib/storage';
import type { Draft } from '../../lib/storage';
import type { Case } from '../../types/delivery';
import Empty from '../../components/Empty';
import Proposals from './Proposals';
import { FactReview, ManualFact } from './FactReview';
import { StaffWindows } from '../windows/WindowChoices';
import History from './History';

type PasteDraft = Draft & { source: string; original_time: string };
const example =
  'cant pick calls till 3, in meetings. after 6 is better. tower B east gate, reception can take it if im not there';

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
      await refresh();
      await onChanged();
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
  const factMessages = new Set(data?.facts.map((f) => f.message_id));
  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(customerLink(data.customer_token));
      setCopied(true);
    } catch {
      setError('Copy the customer link from the field below.');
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
  return (
    <div className="case-stack">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">SHARED DELIVERY RECORD</span>
            <h2>
              {d.reference} · {d.customer_name}
            </h2>
          </div>
          <span className={`badge ${d.status === 'delivered' ? 'badge-success' : ''}`}>
            {d.status === 'delivered' ? 'Delivered' : 'Out for delivery'}
          </span>
        </div>
        <div className="case-summary">
          <p>
            {d.address} · {d.neighborhood}
          </p>
          <div className="window-comparison">
            <div>
              <small>Original plan</small>
              <strong>{windowLabel(d.planned_start, d.planned_end)}</strong>
            </div>
            <div>
              <small>Current accepted window</small>
              <strong>{windowLabel(d.accepted_start, d.accepted_end)}</strong>
            </div>
          </div>
          <span className="fine-print">
            Times in {d.timezone} · shift {windowLabel(d.driver.shift_start, d.driver.shift_end)}
          </span>
        </div>
        <div className="share-box">
          <div>
            <strong>Reach the customer before the visit</strong>
            <p>Share this link in your existing morning message. Opens without a login.</p>
          </div>
          <div className="actions">
            <button className="btn btn-outline btn-small" onClick={() => void copy()}>
              <Copy size={14} />
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <a
              className="btn btn-outline btn-small"
              href={customerLink(data.customer_token)}
              target="_blank"
              rel="noreferrer"
            >
              <ArrowUpRight size={14} />
              Customer page
            </a>
          </div>
          <input
            aria-label="Customer delivery link"
            readOnly
            value={customerLink(data.customer_token)}
            onFocus={(e) => e.target.select()}
          />
        </div>
        {d.driver_note && (
          <div className="section-body">
            <div className="confirmed-note">
              <span className="eyebrow">DRIVER SEES · CONFIRMED ONLY</span>
              <p>{d.driver_note}</p>
            </div>
          </div>
        )}
      </section>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      <Proposals
        facts={data.facts}
        messages={data.messages}
        renderActions={
          d.status === 'delivered'
            ? undefined
            : (fact) => (
                <FactReview
                  key={fact.id}
                  fact={fact}
                  base={base}
                  token={token}
                  onChanged={changed}
                />
              )
        }
        manualForm={
          d.status === 'delivered' ? undefined : (
            <ManualFact messages={data.messages} base={base} token={token} onChanged={changed} />
          )
        }
      />
      <StaffWindows delivery={d} token={token} base={base} onChanged={changed} />
      <section className="panel">
        <div className="panel-heading">
          <h2>Original conversation</h2>
          <span className="counter">{data.messages.length}</span>
        </div>
        {!data.messages.length ? (
          <Empty title="Waiting for the customer’s reply">
            Open the customer page, or paste a reply from an existing channel below.
          </Empty>
        ) : (
          <div className="thread">
            {data.messages.map((m) => (
              <article className="message" key={m.id}>
                <div className="message-meta">
                  <strong>
                    {m.source === 'customer'
                      ? 'Customer link'
                      : m.source === 'whatsapp'
                        ? 'WhatsApp · pasted by staff'
                        : m.source === 'sms'
                          ? 'SMS · pasted by staff'
                          : 'Staff note'}
                  </strong>
                  <time dateTime={m.received_at}>{sourceTime(m.received_at)}</time>
                </div>
                <p>{m.text}</p>
                <small>
                  {m.original_sent_at
                    ? `Original time: ${new Date(m.original_sent_at).toLocaleString()}`
                    : 'Original sent time unknown · relative dates need clarification'}
                </small>
                {['pending', 'processing'].includes(m.ai_state) && (
                  <small role="status">Interpreting… proposals appear here when ready.</small>
                )}
                {d.status !== 'delivered' && (
                  <div className="actions">
                    {m.retryable && (
                      <button
                        type="button"
                        className="btn btn-outline btn-small"
                        disabled={busy}
                        onClick={() => void messageAction(m.id, 'retry')}
                      >
                        Retry interpretation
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
                    {m.handled_at && <small>Handled · nothing to extract</small>}
                    {m.source !== 'customer' && !m.original_sent_at && (
                      <>
                        <input
                          type="datetime-local"
                          aria-label="Original sent time"
                          value={originalTimes[m.id] ?? ''}
                          disabled={busy}
                          onChange={(e) =>
                            setOriginalTimes({ ...originalTimes, [m.id]: e.target.value })
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          disabled={busy || !originalTimes[m.id]}
                          onClick={() =>
                            void messageAction(m.id, 'original-time', {
                              original_sent_at: new Date(originalTimes[m.id]).toISOString(),
                            })
                          }
                        >
                          Record original time
                        </button>
                      </>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
        {d.status !== 'delivered' && (
          <details className="paste-reply">
            <summary>
              <MessageSquarePlus size={17} />
              Add a reply from another channel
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
                  Original sent time · optional
                  <input
                    type="datetime-local"
                    value={draft.original_time}
                    disabled={busy}
                    onChange={(e) => edit({ original_time: e.target.value })}
                  />
                  <small>Use your device’s local timezone.</small>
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
                  placeholder="Paste the original reply, including any conditions…"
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
                Saved locally as you type. The example fills text only; interpretation uses the
                configured provider.
              </p>
            </form>
          </details>
        )}
      </section>
      <History base={base} token={token} />
    </div>
  );
}
