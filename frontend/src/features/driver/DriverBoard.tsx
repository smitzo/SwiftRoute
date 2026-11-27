import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowDownWideNarrow, CheckCircle2, MapPin } from 'lucide-react';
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
      <summary>Record the handover</summary>
      <form onSubmit={submit}>
        <p className="fine-print">Only after the driver confirms the parcel was handed over.</p>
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
    <section className="panel driver-board" aria-labelledby="driver-board-heading">
      <div className="panel-heading">
        <div>
          <h2 id="driver-board-heading">
            {data.driver.name} · {data.driver.city}
          </h2>
          <p className="fine-print">
            Confirmed instructions only. Replies and accepted windows never reorder this list.
          </p>
        </div>
        <button
          className="btn btn-small"
          disabled={readOnly || busy || data.stops.length < 2}
          onClick={() => void order('time')}
        >
          <ArrowDownWideNarrow size={14} />
          Sort by time
        </button>
      </div>
      {error && (
        <div role="alert" className="notice notice-error">
          {error}
        </div>
      )}
      {!data.stops.length && (
        <Empty title="All stops completed">The handover records are listed below.</Empty>
      )}
      <ol className="route">
        {data.stops.map((d, i) => {
          const notes = d.driver_note ? d.driver_note.split(' · ') : [];
          return (
            <li className="route-stop" key={d.id}>
              <span className="route-n num">{i + 1}</span>
              <div className="route-when">
                <strong className="num">{windowLabel(d.accepted_start, d.accepted_end)}</strong>
                {d.pending ? (
                  <span className="chip chip-warn">Update pending</span>
                ) : (
                  <span className="chip chip-plain">Current</span>
                )}
              </div>
              <div className="route-what">
                <strong>{d.customer_name}</strong>
                <span className="route-address">
                  <MapPin size={13} />
                  {d.address}, {d.neighborhood}
                </span>
                {notes.length ? (
                  <ul className="route-notes">
                    {notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="fine-print">No extra instructions confirmed.</span>
                )}
                {!readOnly && <Completion delivery={d} token={token} onChanged={onChanged} />}
              </div>
              <div className="route-tools">
                <div className="order-controls">
                  <button
                    className="icon-button"
                    disabled={readOnly || busy || i === 0}
                    onClick={() => void order('up', d.id)}
                    aria-label={`Move ${d.reference} earlier`}
                    title="Move earlier"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    className="icon-button"
                    disabled={readOnly || busy || i === data.stops.length - 1}
                    onClick={() => void order('down', d.id)}
                    aria-label={`Move ${d.reference} later`}
                    title="Move later"
                  >
                    <ArrowDown size={15} />
                  </button>
                </div>
                <button className="btn btn-ghost btn-small" onClick={() => onReview(d.id)}>
                  <span className="num">{d.reference}</span>
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {data.completed.length > 0 && (
        <>
          <h3 className="label route-group">Done · {data.completed.length}</h3>
          <ul className="route-done">
            {data.completed.map((d) => (
              <li key={d.id}>
                <CheckCircle2 size={14} />
                <span>
                  <span className="num">{d.reference}</span> · {d.customer_name}, {d.neighborhood}
                </span>
                <button className="btn btn-ghost btn-small" onClick={() => onReview(d.id)}>
                  View record
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
