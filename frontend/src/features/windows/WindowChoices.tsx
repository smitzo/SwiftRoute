import { useState } from 'react';
import { Check } from 'lucide-react';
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
  const status =
    latest &&
    (latest.state === 'pending'
      ? 'Requested. We’ll confirm shortly.'
      : latest.state === 'accepted'
        ? 'Confirmed.'
        : latest.state === 'follow_up'
          ? 'The team will contact you about another time.'
          : 'Not available. Tell us below what would work.');
  return (
    <section className="choose" aria-labelledby="choose-heading">
      <h2 id="choose-heading">Pick a delivery time</h2>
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
