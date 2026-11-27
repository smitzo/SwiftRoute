import { windowLabel } from '../../lib/api';
import type { Delivery, Stops } from '../../types/delivery';

function stopState(d: Delivery) {
  if (d.status === 'delivered') return <span className="chip chip-ok">Delivered</span>;
  if (d.window_requests.some((w) => w.state === 'pending'))
    return <span className="chip chip-warn">Window request</span>;
  if (d.pending) return <span className="chip chip-warn">Reply to review</span>;
  return null;
}

function StopRow({
  delivery: d,
  selected,
  onSelect,
}: {
  delivery: Delivery;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        className={`stop-row ${selected ? 'selected' : ''} ${d.status === 'delivered' ? 'done' : ''}`}
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
      >
        <span className="num">
          {d.accepted_start === null ? 'No window' : windowLabel(d.accepted_start, d.accepted_end)}
        </span>
        <strong>{d.customer_name}</strong>
        <small>
          <span className="num">{d.reference}</span>
          {stopState(d) ?? <span className="stop-place">{d.neighborhood}</span>}
        </small>
      </button>
    </li>
  );
}

export default function StopList({
  data,
  selected,
  onSelect,
}: {
  data: Stops;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const review = data.stops.filter((d) => d.pending).length;
  return (
    <section className="panel stop-panel" aria-labelledby="stops-heading">
      <div className="panel-heading">
        <h2 id="stops-heading">Stops</h2>
        <span className="counter">
          {data.stops.length} open{review ? ` · ${review} to review` : ''}
        </span>
      </div>
      <ol className="stop-list">
        {data.stops.map((d) => (
          <StopRow
            key={d.id}
            delivery={d}
            selected={selected === d.id}
            onSelect={() => onSelect(d.id)}
          />
        ))}
      </ol>
      {data.completed.length > 0 && (
        <>
          <h3 className="stop-group label">Done · {data.completed.length}</h3>
          <ol className="stop-list">
            {data.completed.map((d) => (
              <StopRow
                key={d.id}
                delivery={d}
                selected={selected === d.id}
                onSelect={() => onSelect(d.id)}
              />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
