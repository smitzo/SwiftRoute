import { windowLabel } from '../../lib/api';
import type { Delivery, Stops } from '../../types/delivery';

function reason(d: Delivery) {
  if (d.window_requests.some((w) => w.state === 'pending')) return 'Time to agree';
  return 'Reply to check';
}

function Group({
  title,
  stops,
  selected,
  onSelect,
  attention = false,
}: {
  title: string;
  stops: Delivery[];
  selected: string;
  onSelect: (id: string) => void;
  attention?: boolean;
}) {
  if (!stops.length) return null;
  return (
    <>
      <h3 className="stop-group label">
        {title} · {stops.length}
      </h3>
      <ol className="stop-list">
        {stops.map((d) => (
          <li key={d.id}>
            <button
              className={`stop-row ${selected === d.id ? 'selected' : ''} ${d.status === 'delivered' ? 'done' : ''}`}
              onClick={() => onSelect(d.id)}
              aria-current={selected === d.id ? 'true' : undefined}
            >
              <span className="num">
                {d.accepted_start === null
                  ? 'Any time'
                  : windowLabel(d.accepted_start, d.accepted_end)}
              </span>
              <strong>{d.customer_name}</strong>
              <small>
                {attention ? <span className="chip chip-warn">{reason(d)}</span> : d.neighborhood}
              </small>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Stops that need staff come first; everything else stays out of the way. */
export default function StopList({
  data,
  selected,
  onSelect,
}: {
  data: Stops;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const needs = data.stops.filter((d) => d.pending);
  const rest = data.stops.filter((d) => !d.pending);
  return (
    <nav className="panel stop-panel" aria-label="Stops">
      {!needs.length && <p className="stop-clear">Nothing needs you right now.</p>}
      <Group title="Needs you" stops={needs} selected={selected} onSelect={onSelect} attention />
      <Group title="Other stops" stops={rest} selected={selected} onSelect={onSelect} />
      <Group title="Delivered" stops={data.completed} selected={selected} onSelect={onSelect} />
    </nav>
  );
}
