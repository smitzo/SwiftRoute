import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { api, clock, errorText, windowLabel } from '../../lib/api';
import type { Case, Fact, Stage } from '../../types/delivery';
import { blockingFlags, problemOf } from '../review/Proposals';
import { ReplyItem } from './Chatter';
import { STAGES } from './stages';

const suggestions = (facts: Fact[]) =>
  facts.filter(
    (f) =>
      f.kind !== 'delivery_window' &&
      f.kind !== 'question' &&
      ['proposed', 'invalid'].includes(f.state),
  );
const questions = (facts: Fact[]) =>
  facts.filter((f) => f.kind === 'question' && f.state === 'proposed');

export default function DeliveryForm({
  token,
  deliveryId,
  stage,
  onChanged,
}: {
  token: string;
  deliveryId: string;
  stage?: Stage;
  onChanged: () => Promise<void>;
}) {
  const base = `/api/operations/deliveries/${deliveryId}`;
  const [data, setData] = useState<Case | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lit, setLit] = useState<string | null>(null);
  const [line, setLine] = useState('');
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
    }, 6000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function post(path: string, body: object = {}) {
    setBusy(true);
    setError('');
    try {
      await api(`${base}${path}`, token, body);
      await refresh();
      await onChanged();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return error ? (
      <div className="notice notice-error" role="alert">
        {error}
      </div>
    ) : (
      <p className="loading">Opening the delivery…</p>
    );

  const d = data.delivery;
  const open = d.status !== 'delivered';
  const current = windowLabel(d.accepted_start, d.accepted_end);
  const shift = windowLabel(d.driver.shift_start, d.driver.shift_end);
  const request = d.window_requests.find((w) => w.state === 'pending');
  const asked = [...data.facts]
    .reverse()
    .find((f) => f.kind === 'delivery_window' && ['proposed', 'invalid'].includes(f.state));
  const askedClean =
    asked &&
    asked.value.start_minute != null &&
    asked.value.end_minute != null &&
    !asked.flags.some((f) => blockingFlags.has(f));
  const chips = suggestions(data.facts);
  const qs = questions(data.facts);
  const lines = d.note_lines ?? [];
  const manual = data.messages.some((m) => m.ai_state === 'manual' && !m.handled_at);
  const factMessages = new Set(data.facts.map((f) => f.message_id));

  // Time decision: header buttons plus one sentence in the sheet.
  let timeActions: React.ReactNode = null;
  let timeAlert: React.ReactNode = null;
  if (open && request) {
    const chosen = windowLabel(request.start_minute, request.end_minute);
    timeAlert = (
      <p>
        Customer chose <b className="num">{chosen}</b>. It fits the shift ({shift}).
      </p>
    );
    timeActions = (
      <>
        <button
          className="btn btn-primary btn-small"
          disabled={busy}
          onClick={() => void post(`/windows/${request.id}`, { action: 'accept' })}
        >
          Accept {chosen}
        </button>
        <button
          className="btn btn-small"
          disabled={busy}
          onClick={() => void post(`/windows/${request.id}`, { action: 'decline' })}
        >
          Keep {current}
        </button>
      </>
    );
  } else if (open && asked && !d.offered_windows.length) {
    const s = asked.value.start_minute;
    timeAlert = (
      <p>
        Customer wants <q>{asked.quote}</q>.{' '}
        {askedClean
          ? `That fits the shift (${shift}).`
          : s != null && s >= d.driver.shift_end
            ? `That is after the shift ends at ${clock(d.driver.shift_end)}.`
            : 'There is no exact time to agree.'}
      </p>
    );
    timeActions = (
      <>
        {askedClean ? (
          <button
            className="btn btn-primary btn-small"
            disabled={busy}
            onClick={() => void post(`/facts/${asked.id}`, { action: 'confirm' })}
          >
            Accept {windowLabel(asked.value.start_minute ?? null, asked.value.end_minute ?? null)}
          </button>
        ) : (
          <button
            className="btn btn-primary btn-small"
            disabled={busy}
            onClick={() => void post('/clarification')}
          >
            Offer times
          </button>
        )}
        <button
          className="btn btn-small"
          disabled={busy}
          onClick={() => void post(`/facts/${asked.id}`, { action: 'reject' })}
        >
          Keep {current}
        </button>
      </>
    );
  } else if (open && d.offered_windows.length > 0) {
    timeAlert = (
      <p>
        Times offered on the customer’s page:{' '}
        <span className="num">
          {d.offered_windows.map((w) => windowLabel(w.start_minute, w.end_minute)).join(', ')}
        </span>
        . Waiting for their choice.
      </p>
    );
  }

  return (
    <div className="record">
      <div className="record-head">
        <div className="actions">{timeActions}</div>
        <div className="statusbar" aria-label="Stage">
          {STAGES.map((s) => (
            <span
              key={s.id}
              className={s.id === stage ? 'on' : ''}
              aria-current={s.id === stage ? 'step' : undefined}
            >
              {s.label}
            </span>
          ))}
        </div>
      </div>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      <div className="record-body">
        <article className="sheet">
          <h1>{d.customer_name}</h1>
          <dl className="fields">
            <div>
              <dt>Reference</dt>
              <dd>{d.reference}</dd>
            </div>
            <div>
              <dt>Window</dt>
              <dd className="num">
                {current}
                {d.planned_start !== d.accepted_start && (
                  <span className="muted">
                    {' '}
                    (was {windowLabel(d.planned_start, d.planned_end)})
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd>
                {d.address}, {d.neighborhood}
              </dd>
            </div>
            <div>
              <dt>Driver</dt>
              <dd>
                {d.driver.name} <span className="muted num">{shift}</span>
              </dd>
            </div>
          </dl>

          {timeAlert && <div className="alert">{timeAlert}</div>}

          {open && (chips.length > 0 || qs.length > 0) && (
            <section className="group">
              <h2 className="group-title">Suggested from the reply · tap ✓ to add to the note</h2>
              <ul className="chips">
                {chips.map((f) => {
                  const problem = problemOf(f);
                  const blocked = f.flags.some((fl) => blockingFlags.has(fl));
                  return (
                    <li
                      key={f.id}
                      className={`chip ${lit === f.id ? 'lit' : ''} ${blocked ? 'blocked' : ''}`}
                      onMouseEnter={() => setLit(f.id)}
                      onMouseLeave={() => setLit(null)}
                    >
                      <span>
                        {f.value.label}
                        {blocked && problem && <small>{problem.text}</small>}
                      </span>
                      <button
                        className="yes"
                        disabled={busy || blocked}
                        aria-label={`Add to the note: ${f.value.label}`}
                        title={blocked ? 'Write your own line instead' : 'Add to the note'}
                        onClick={() => void post(`/facts/${f.id}`, { action: 'confirm' })}
                      >
                        <Check size={15} />
                      </button>
                      <button
                        disabled={busy}
                        aria-label={`Leave out: ${f.value.label}`}
                        title="Leave out"
                        onClick={() => void post(`/facts/${f.id}`, { action: 'reject' })}
                      >
                        <X size={15} />
                      </button>
                    </li>
                  );
                })}
                {qs.map((q) => (
                  <li key={q.id} className="chip question">
                    <span>Question: {q.value.label}</span>
                    <button
                      disabled={busy}
                      aria-label="Dismiss question"
                      title="Dismiss"
                      onClick={() => void post(`/facts/${q.id}`, { action: 'reject' })}
                    >
                      <X size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {open && manual && !chips.length && (
            <p className="hint">
              Automatic reading is off. Read the reply and write the lines for the driver below.
            </p>
          )}

          <section className="group">
            <h2 className="group-title">Driver’s note</h2>
            <div className="note">
              {lines.length ? (
                <ul>
                  {lines.map((l) => (
                    <li key={l.id}>
                      <span>{l.text}</span>
                      {open && (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => void post(`/note-lines/${l.id}/remove`)}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Empty. The driver sees only what is written here.</p>
              )}
              {open && (
                <form
                  className="add-line"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (line.trim() && (await post('/note-lines', { text: line.trim() })))
                      setLine('');
                  }}
                >
                  <input
                    value={line}
                    maxLength={240}
                    onChange={(e) => setLine(e.target.value)}
                    placeholder="Add a line for the driver"
                    aria-label="Add a line for the driver"
                  />
                  <button className="btn btn-small" disabled={busy || !line.trim()}>
                    Add
                  </button>
                </form>
              )}
            </div>
          </section>
        </article>

        <aside className="chatter" aria-label="Messages">
          {data.messages.length ? (
            <ol className="msgs">
              {data.messages.map((m) => (
                <ReplyItem
                  key={m.id}
                  message={m}
                  name={d.customer_name}
                  facts={data.facts}
                  lit={lit}
                  onLight={setLit}
                  actions={
                    open &&
                    !m.handled_at &&
                    !factMessages.has(m.id) &&
                    !['pending', 'processing'].includes(m.ai_state) ? (
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => void post(`/messages/${m.id}/handled`)}
                      >
                        Nothing to note
                      </button>
                    ) : null
                  }
                />
              ))}
            </ol>
          ) : (
            <p className="muted">
              No reply yet. The customer has a link in this morning’s message.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
