import { useState } from 'react';
import { Check, Send, X } from 'lucide-react';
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

function ShiftBar({ delivery, asked }: { delivery: Delivery; asked: Fact | undefined }) {
  const { shift_start, shift_end } = delivery.driver;
  const from = Math.max(0, Math.floor((shift_start - 60) / 60) * 60);
  const to = Math.min(1440, Math.ceil((shift_end + 120) / 60) * 60);
  const pos = (m: number) => `${((Math.min(Math.max(m, from), to) - from) / (to - from)) * 100}%`;
  const span = (a: number, b: number) => ({ left: pos(a), width: `calc(${pos(b)} - ${pos(a)})` });
  const request = delivery.window_requests.find((w) => w.state === 'pending');
  const askStart = asked?.value.start_minute;
  const askEnd = asked?.value.end_minute;
  const ticks = [];
  for (let m = from; m <= to; m += 180) ticks.push(m);
  return (
    <figure className="shift-bar">
      <div
        className="shift-track"
        role="img"
        aria-label={`Shift ${windowLabel(shift_start, shift_end)}.${
          askStart != null ? ` Customer asked from ${clock(askStart)}.` : ''
        }${request ? ` Customer chose ${windowLabel(request.start_minute, request.end_minute)}.` : ''}`}
      >
        <span className="shift-on" style={span(shift_start, shift_end)} />
        {delivery.accepted_start != null && delivery.accepted_end != null && (
          <span
            className="shift-accepted"
            style={span(delivery.accepted_start, delivery.accepted_end)}
          />
        )}
        {askStart != null && <span className="shift-asked" style={span(askStart, askEnd ?? to)} />}
        {request && (
          <span className="shift-chosen" style={span(request.start_minute, request.end_minute)} />
        )}
      </div>
      <div className="shift-scale num" aria-hidden="true">
        {ticks.map((m) => (
          <span key={m} style={{ left: pos(m) }}>
            {String(Math.floor(m / 60)).padStart(2, '0')}
          </span>
        ))}
      </div>
      <figcaption className="shift-legend">
        <span>
          <i className="key key-on" />
          Shift
        </span>
        <span>
          <i className="key key-accepted" />
          Accepted
        </span>
        {askStart != null && (
          <span>
            <i className="key key-asked" />
            Asked
          </span>
        )}
        {request && (
          <span>
            <i className="key key-chosen" />
            Chosen
          </span>
        )}
      </figcaption>
    </figure>
  );
}

export function StaffWindows({
  delivery,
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
  const [reason, setReason] = useState('');
  const pending = delivery.window_requests.filter((w) => w.state === 'pending');
  const asked = [...facts]
    .reverse()
    .find((f) => f.kind === 'delivery_window' && ['proposed', 'invalid'].includes(f.state));
  async function offer() {
    setBusy(true);
    setError('');
    try {
      await api(`${base}/clarification`, token, {});
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function decide(id: string, action: 'accept' | 'decline' | 'follow_up') {
    setBusy(true);
    setError('');
    try {
      await api(`${base}/windows/${id}`, token, { action, reason });
      await onChanged();
      setReason('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (delivery.status === 'delivered') return null;
  return (
    <section className="panel" aria-labelledby="window-heading">
      <div className="panel-heading">
        <h2 id="window-heading">Delivery time</h2>
        <span className="counter num">
          Shift {windowLabel(delivery.driver.shift_start, delivery.driver.shift_end)}
        </span>
      </div>
      <div className="section-body">
        <ShiftBar delivery={delivery} asked={asked} />
        {pending.map((w) => (
          <div className="window-decision" key={w.id}>
            <div className="window-line">
              <strong className="num">{windowLabel(w.start_minute, w.end_minute)}</strong>
              <span>Customer chose</span>
            </div>
            <p className="fine-print">
              The accepted window stays{' '}
              {windowLabel(delivery.accepted_start, delivery.accepted_end)} until you accept. The
              stop order does not change.
            </p>
            <label>
              Note <small>optional</small>
              <input maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="actions">
              <button
                className="btn btn-primary btn-small"
                disabled={busy}
                onClick={() => void decide(w.id, 'accept')}
              >
                <Check size={14} />
                Accept {windowLabel(w.start_minute, w.end_minute)}
              </button>
              <button
                className="btn btn-small"
                disabled={busy}
                onClick={() => void decide(w.id, 'follow_up')}
              >
                Follow up
              </button>
              <button
                className="btn btn-ghost btn-small"
                disabled={busy}
                onClick={() => void decide(w.id, 'decline')}
              >
                <X size={14} />
                Decline
              </button>
            </div>
          </div>
        ))}
        {delivery.offered_windows.length > 0 && !pending.length && (
          <div className="window-line">
            <span className="num">
              {delivery.offered_windows
                .map((w) => windowLabel(w.start_minute, w.end_minute))
                .join(' · ')}
            </span>
            <span>Offered on the customer page</span>
          </div>
        )}
        {error && (
          <div role="alert" className="notice notice-error">
            {error}
          </div>
        )}
        <div className="actions">
          <button className="btn btn-small" disabled={busy} onClick={() => void offer()}>
            <Send size={14} />
            {busy
              ? 'Saving…'
              : delivery.offered_windows.length
                ? 'Offer windows again'
                : 'Offer windows in the shift'}
          </button>
        </div>
        <p className="fine-print">
          Offered windows appear on the customer page. Nothing is sent by WhatsApp or SMS.
        </p>
      </div>
    </section>
  );
}
