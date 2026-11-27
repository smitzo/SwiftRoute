import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowDownWideNarrow,
  CheckCircle2,
  ClipboardList,
  MapPin,
} from 'lucide-react';
import { api, errorText, windowLabel } from '../../lib/api';
import type { Delivery, Stops } from '../../types/delivery';
import Empty from '../../components/Empty';

function Completion({
  delivery,
  token,
  onChanged,
}: {
  delivery: Delivery;
  token: string;
  onChanged: () => Promise<void>;
}) {
  const [evidence, setEvidence] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/api/operations/deliveries/${delivery.id}/complete`, token, { evidence });
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="completion">
      <summary>
        <CheckCircle2 size={14} />
        Record driver confirmation
      </summary>
      <form onSubmit={submit}>
        <p className="fine-print">
          Complete this only after the driver explicitly confirms the handover.
        </p>
        <label>
          Handover evidence
          <textarea
            rows={2}
            required
            minLength={8}
            maxLength={500}
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            placeholder="Driver confirmed the parcel was handed to the customer at 14:20."
          />
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            required
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
          />
          The driver confirmed delivery.
        </label>
        {error && (
          <div role="alert" className="notice notice-error">
            {error}
          </div>
        )}
        <button
          className="btn btn-primary btn-small"
          disabled={busy || !checked || evidence.trim().length < 8}
          type="submit"
        >
          {busy ? 'Recording…' : 'Mark delivered'}
        </button>
      </form>
    </details>
  );
}

export default function DriverBoard({
  data,
  token,
  onChanged,
  onReview,
  readOnly = false,
}: {
  data: Stops;
  token: string;
  onChanged: () => Promise<void>;
  onReview: (id: string) => void;
  readOnly?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function order(action: 'up' | 'down' | 'time', deliveryId?: string) {
    if (readOnly) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/operations/order', token, { action, delivery_id: deliveryId });
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="driver-board">
      <div className="driver-board-header">
        <div>
          <h2>
            {data.driver.name} · {data.driver.city}
          </h2>
          <p>Confirmed instructions · {data.timezone}</p>
        </div>
        <button
          className="btn btn-outline btn-small"
          disabled={readOnly || busy || data.stops.length < 2}
          onClick={() => void order('time')}
        >
          <ArrowDownWideNarrow size={16} />
          Sort by time
        </button>
      </div>
      <div className="notice notice-info">
        Use local knowledge to move stops. Customer replies and accepted windows never change this
        sequence automatically.
      </div>
      {error && (
        <div role="alert" className="notice notice-error">
          {error}
        </div>
      )}
      {!data.stops.length && (
        <div className="panel">
          <Empty title="All stops completed">The confirmed handover records are saved below.</Empty>
        </div>
      )}
      <div className="driver-stops">
        {data.stops.map((d, i) => (
          <article className="driver-stop panel" key={d.id}>
            <div className="driver-stop-top">
              <span className="driver-index">{String(i + 1).padStart(2, '0')}</span>
              <div className="driver-stop-title">
                <span className="eyebrow">
                  {d.reference} · {d.neighborhood}
                </span>
                <h3>{d.customer_name}</h3>
              </div>
              <strong className="driver-window">
                {windowLabel(d.accepted_start, d.accepted_end)}
              </strong>
              <div className="order-controls">
                <button
                  className="icon-button"
                  disabled={readOnly || busy || i === 0}
                  onClick={() => void order('up', d.id)}
                  aria-label={`Move ${d.reference} earlier`}
                  title="Move earlier"
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  className="icon-button"
                  disabled={readOnly || busy || i === data.stops.length - 1}
                  onClick={() => void order('down', d.id)}
                  aria-label={`Move ${d.reference} later`}
                  title="Move later"
                >
                  <ArrowDown size={16} />
                </button>
              </div>
            </div>
            <p className="driver-address">
              <MapPin size={15} />
              {d.address}
            </p>
            {d.driver_note ? (
              <p className="driver-note">{d.driver_note}</p>
            ) : (
              <p className="driver-note driver-note-empty">No additional instructions confirmed.</p>
            )}
            <div className="driver-stop-bottom">
              {d.pending ? (
                <span className="badge badge-pending">New information awaiting review</span>
              ) : (
                <span className="badge badge-success">Current confirmed record</span>
              )}
              <button className="btn btn-ghost btn-small" onClick={() => onReview(d.id)}>
                <ClipboardList size={14} />
                Open case
              </button>
            </div>
            {!readOnly && <Completion delivery={d} token={token} onChanged={onChanged} />}
          </article>
        ))}
      </div>
      {data.completed.length > 0 && (
        <section className="panel completed-list">
          <div className="panel-heading">
            <h2>
              <CheckCircle2 size={17} />
              Completed deliveries
            </h2>
            <span className="counter">{data.completed.length}</span>
          </div>
          {data.completed.map((d) => (
            <div className="completed-row" key={d.id}>
              <div>
                <strong>
                  {d.reference} · {d.customer_name}
                </strong>
                <p>{d.neighborhood}</p>
              </div>
              <button className="btn btn-outline btn-small" onClick={() => onReview(d.id)}>
                View record
              </button>
            </div>
          ))}
        </section>
      )}
    </section>
  );
}
