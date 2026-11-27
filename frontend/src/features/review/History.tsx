import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, errorText } from '../../lib/api';
import type { CaseEvent } from '../../types/delivery';

const labels: Record<string, string> = {
  example_created: 'Fictional day created',
  reply_received: 'Original reply received',
  interpretation_proposed: 'Proposals saved from a reply',
  interpretation_unavailable: 'Interpretation unavailable; reply preserved',
  windows_offered: 'Specific delivery windows offered',
  window_requested: 'Customer requested a window',
  window_decided: 'Staff decided the window request',
  order_changed: 'Driver stop order changed',
  delivery_completed: 'Driver-confirmed delivery recorded',
  manual_fact_proposed: 'Staff proposed a quoted fact',
  fact_reviewed: 'Staff reviewed a fact',
  message_handled: 'Staff marked a reply as having nothing to extract',
  interpretation_retry_requested: 'Staff asked to read a reply again',
  original_time_recorded: 'Staff recorded when a pasted reply was sent',
};

export default function History({ base, token }: { base: string; token: string }) {
  const [events, setEvents] = useState<CaseEvent[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true);
    try {
      setEvents(await api<CaseEvent[]>(`${base}/history`, token));
      setError('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="panel history"
      onToggle={(e) => {
        if (e.currentTarget.open) void refresh();
      }}
    >
      <summary>Case history</summary>
      <div className="history-body">
        <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={13} />
          {busy ? 'Loading…' : 'Refresh activity'}
        </button>
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        <ol>
          {events.map((event) => (
            <li key={event.id}>
              <time className="num" dateTime={event.created_at}>
                {new Date(event.created_at).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
              <strong>{labels[event.kind] || 'Delivery record updated'}</strong>
              {['action', 'reason', 'evidence', 'source'].map((key) =>
                typeof event.payload[key] === 'string' && event.payload[key] ? (
                  <p key={key}>
                    {key === 'action' ? 'Decision: ' : key === 'source' ? 'Source: ' : ''}
                    {String(event.payload[key]).replaceAll('_', ' ')}
                  </p>
                ) : null,
              )}
            </li>
          ))}
        </ol>
        {!events.length && !busy && !error && <p className="muted">No recorded activity yet.</p>}
      </div>
    </details>
  );
}
