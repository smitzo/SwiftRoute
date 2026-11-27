import { useState } from 'react';
import { History as HistoryIcon, RefreshCw } from 'lucide-react';
import { api, errorText } from '../../lib/api';
import type { CaseEvent } from '../../types/delivery';

const labels: Record<string, string> = {
  example_created: 'Fictional day created',
  reply_received: 'Original reply received',
  interpretation_proposed: 'OpenAI proposals saved',
  interpretation_unavailable: 'Interpretation unavailable; reply preserved',
  windows_offered: 'Specific delivery windows offered',
  window_requested: 'Customer requested a window',
  window_decided: 'Staff decided the window request',
  order_changed: 'Driver stop order changed',
  delivery_completed: 'Driver-confirmed delivery recorded',
  manual_fact_proposed: 'Staff proposed a quoted fact',
  fact_reviewed: 'Staff reviewed a fact',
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
      <summary>
        <HistoryIcon size={17} />
        Decisions and activity
      </summary>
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
              <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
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
