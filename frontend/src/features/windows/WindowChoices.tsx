import { useState } from 'react';
import { CalendarClock, Check, Send, X } from 'lucide-react';
import { api, errorText, windowLabel } from '../../lib/api';
import type { Delivery, Window } from '../../types/delivery';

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
  return (
    <section className="panel window-section">
      <h2>
        <CalendarClock size={19} />
        Let’s find a suitable time
      </h2>
      {latest && (
        <div
          className={`notice ${latest.state === 'accepted' ? 'notice-success' : 'notice-warning'}`}
          role="status"
        >
          <div>
            <strong>
              {windowLabel(latest.start_minute, latest.end_minute)} ·{' '}
              {latest.state === 'pending'
                ? 'waiting for staff'
                : latest.state === 'accepted'
                  ? 'accepted by staff'
                  : latest.state === 'follow_up'
                    ? 'needs another arrangement'
                    : 'not accepted'}
            </strong>
            <p>
              {latest.state === 'pending'
                ? 'Your requested window is saved. Your current window stays in place until staff accept the change.'
                : latest.state === 'accepted'
                  ? 'Your current delivery window has been updated.'
                  : 'Please write another message below so staff can agree an alternative.'}
            </p>
          </div>
        </div>
      )}
      {delivery.offered_windows.length > 0 && (
        <>
          <p className="muted">{delivery.clarification}</p>
          <div className="window-options">
            {delivery.offered_windows.map((w) => {
              const requested =
                latest?.state === 'pending' &&
                latest.start_minute === w.start_minute &&
                latest.end_minute === w.end_minute;
              return (
                <button
                  key={w.start_minute}
                  className={`window-option ${requested ? 'requested' : ''}`}
                  disabled={busy || requested}
                  onClick={() => void choose(w)}
                >
                  {windowLabel(w.start_minute, w.end_minute)}
                  <span>{requested ? 'Requested' : 'Request this window'}</span>
                </button>
              );
            })}
          </div>
          <button className="text-button" onClick={onOther}>
            None of these work for me
          </button>
        </>
      )}
      {error && (
        <div role="alert" className="notice notice-error">
          {error}
        </div>
      )}
    </section>
  );
}

export function StaffWindows({
  delivery,
  token,
  base,
  onChanged,
}: {
  delivery: Delivery;
  token: string;
  base: string;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const pending = delivery.window_requests.filter((w) => w.state === 'pending');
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
    <section className="panel">
      <div className="panel-heading">
        <h2>
          <CalendarClock size={17} />
          Agree a delivery window
        </h2>
        {pending.length > 0 && <span className="badge badge-pending">Customer request</span>}
      </div>
      <div className="section-body">
        <p className="muted">
          Shift: {windowLabel(delivery.driver.shift_start, delivery.driver.shift_end)}. A vague or
          out-of-shift request needs clarification before acceptance.
        </p>
        {delivery.offered_windows.length > 0 && (
          <div className="offered-windows">
            <small>AVAILABLE ON THE CUSTOMER PAGE</small>
            <p>
              {delivery.offered_windows
                .map((w) => windowLabel(w.start_minute, w.end_minute))
                .join(' · ')}
            </p>
          </div>
        )}
        {pending.map((w) => (
          <div className="window-request" key={w.id}>
            <div>
              <span className="eyebrow">REQUESTED · NOT YET ACCEPTED</span>
              <h3>{windowLabel(w.start_minute, w.end_minute)}</h3>
            </div>
            <label>
              Decision note · optional
              <input maxLength={400} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            <div className="actions">
              <button
                className="btn btn-primary btn-small"
                disabled={busy}
                onClick={() => void decide(w.id, 'accept')}
              >
                <Check size={14} />
                Accept window
              </button>
              <button
                className="btn btn-outline btn-small"
                disabled={busy}
                onClick={() => void decide(w.id, 'follow_up')}
              >
                Arrange another time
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
            <p className="fine-print">
              Acceptance updates the delivery time. The driver’s stop order stays as arranged.
            </p>
          </div>
        ))}
        {error && (
          <div role="alert" className="notice notice-error">
            {error}
          </div>
        )}
        <button className="btn btn-outline btn-small" disabled={busy} onClick={() => void offer()}>
          <Send size={14} />
          {busy
            ? 'Saving…'
            : delivery.offered_windows.length
              ? 'Refresh offered windows'
              : 'Offer in-shift windows'}
        </button>
        <p className="fine-print">
          This adds a fixed clarification to the customer page. It does not send a WhatsApp or SMS
          message.
        </p>
      </div>
    </section>
  );
}
