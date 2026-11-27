import { useState } from 'react';
import { Check, Send } from 'lucide-react';
import { blockingFlags } from '../review/Proposals';
import { api, clock, errorText, windowLabel } from '../../lib/api';
import type { Delivery, Fact, Window } from '../../types/delivery';

export function CustomerWindows({
  delivery,
  token,
  onChanged,
  onOther,
}: {
  delivery: Delivery;
  token: string;
  onChanged: () => Promise<void>;
  onOther: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = delivery.window_requests[delivery.window_requests.length - 1];
  async function choose(window: Window) {
    setBusy(true);
    setError('');
    try {
      await api('/api/customer/window', token, window);
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (!delivery.clarification && !latest) return null;
  const status =
    latest &&
    (latest.state === 'pending'
      ? 'Requested. Your current time stays until the team confirms.'
      : latest.state === 'accepted'
        ? 'Confirmed by the team.'
        : latest.state === 'follow_up'
          ? 'The team will arrange another time with you.'
          : 'Not available. Please write below what would work.');
  return (
    <section className="choose" aria-labelledby="choose-heading">
      <h2 id="choose-heading">Pick a delivery time</h2>
      {delivery.clarification && <p className="muted">{delivery.clarification}</p>}
      {delivery.offered_windows.length > 0 && (
        <div className="choices">
          {delivery.offered_windows.map((w) => {
            const chosen =
              latest?.state === 'pending' &&
              latest.start_minute === w.start_minute &&
              latest.end_minute === w.end_minute;
            return (
              <button
                key={w.start_minute}
                className="choice num"
                aria-pressed={chosen}
                disabled={busy}
                onClick={() => !chosen && void choose(w)}
              >
                {windowLabel(w.start_minute, w.end_minute)}
                {chosen && <Check size={16} />}
              </button>
            );
          })}
        </div>
      )}
      {latest && (
        <p className={`choose-status ${latest.state === 'accepted' ? 'ok' : ''}`} role="status">
          <span className="num">{windowLabel(latest.start_minute, latest.end_minute)}</span> ·{' '}
          {status}
        </p>
      )}
      {delivery.offered_windows.length > 0 && (
        <button className="text-button" onClick={onOther}>
          None of these work
        </button>
      )}
      {error && (
        <div role="alert" className="notice notice-error">
          {error}
        </div>
      )}
    </section>
  );
}

const fits = (start: number, end: number, d: Delivery) =>
  d.driver.shift_start <= start && end <= d.driver.shift_end;

/**
 * One time decision at a time: a customer's chosen window, a time they asked for,
 * or windows waiting on the customer. Renders nothing when no time needs attention.
 */
export function TimeDecision({
  delivery: d,
  facts,
  token,
  base,
  onChanged,
}: {
  delivery: Delivery;
  facts: Fact[];
  token: string;
  base: string;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shift = windowLabel(d.driver.shift_start, d.driver.shift_end);
  const request = d.window_requests.find((w) => w.state === 'pending');
  const asked = [...facts]
    .reverse()
    .find((f) => f.kind === 'delivery_window' && ['proposed', 'invalid'].includes(f.state));
  async function post(path: string, body: object) {
    setBusy(true);
    setError('');
    try {
      await api(`${base}${path}`, token, body);
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (d.status === 'delivered') return null;
  let body: React.ReactNode = null;
  if (request) {
    const label = windowLabel(request.start_minute, request.end_minute);
    const ok = fits(request.start_minute, request.end_minute, d);
    body = (
      <>
        <p>
          Customer chose <strong className="num">{label}</strong>.{' '}
          <span className={ok ? 'ok' : 'problem bad'}>
            {ok ? `Fits the shift (${shift}).` : `Outside the shift (${shift}).`}
          </span>
        </p>
        <div className="actions">
          <button
            className="btn btn-primary btn-small"
            disabled={busy || !ok}
            onClick={() => void post(`/windows/${request.id}`, { action: 'accept' })}
          >
            <Check size={14} />
            Accept {label}
          </button>
          <button
            className="btn btn-small"
            disabled={busy}
            onClick={() => void post(`/windows/${request.id}`, { action: 'follow_up' })}
          >
            Not possible
          </button>
        </div>
      </>
    );
  } else if (asked) {
    const { start_minute: s, end_minute: e } = asked.value;
    const clean = s != null && e != null && !asked.flags.some((f) => blockingFlags.has(f));
    const reason =
      s != null && s >= d.driver.shift_end
        ? `That is after the shift ends (${clock(d.driver.shift_end)}).`
        : s == null || e == null
          ? 'There is no exact time to agree.'
          : clean
            ? `Fits the shift (${shift}).`
            : `It doesn’t fit the shift (${shift}).`;
    body = (
      <>
        <p>
          Customer asked: <q>{asked.quote}</q>{' '}
          <span className={clean ? 'ok' : 'problem bad'}>{reason}</span>
        </p>
        {d.offered_windows.length > 0 && (
          <p className="muted">
            Offered on their page:{' '}
            <span className="num">
              {d.offered_windows.map((w) => windowLabel(w.start_minute, w.end_minute)).join(', ')}
            </span>
            . Waiting for their choice.
          </p>
        )}
        <div className="actions">
          {clean ? (
            <button
              className="btn btn-primary btn-small"
              disabled={busy}
              onClick={() => void post(`/facts/${asked.id}`, { action: 'confirm' })}
            >
              <Check size={14} />
              Accept {windowLabel(s, e)}
            </button>
          ) : (
            !d.offered_windows.length && (
              <button
                className="btn btn-primary btn-small"
                disabled={busy}
                onClick={() => void post('/clarification', {})}
              >
                <Send size={14} />
                Offer times in the shift
              </button>
            )
          )}
          <button
            className="btn btn-ghost btn-small"
            disabled={busy}
            onClick={() => void post(`/facts/${asked.id}`, { action: 'reject' })}
          >
            Dismiss
          </button>
        </div>
      </>
    );
  } else if (d.offered_windows.length > 0) {
    body = (
      <p className="muted">
        Offered on the customer page:{' '}
        <span className="num">
          {d.offered_windows.map((w) => windowLabel(w.start_minute, w.end_minute)).join(', ')}
        </span>
        . Waiting for their choice.
      </p>
    );
  }
  if (!body) return null;
  return (
    <section className="case-section time-decision" aria-labelledby="time-heading">
      <h2 id="time-heading" className="label">
        Delivery time
      </h2>
      {body}
      {error && (
        <div role="alert" className="notice notice-error">
          {error}
        </div>
      )}
    </section>
  );
}
