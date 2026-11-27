import { windowLabel } from '../../lib/api';
import type { Delivery } from '../../types/delivery';
import { STAGES, stageOf, tagsOf } from './stages';

const initials = (name: string) =>
  name
    .split(' ')
    .map((p) => p[0])
    .join('');

export function DeliveryCard({ delivery: d, onOpen }: { delivery: Delivery; onOpen: () => void }) {
  const driver = d.driver.name;
  const lines = d.note_lines?.length ?? 0;
  return (
    <button className="card" onClick={onOpen}>
      <span className="card-top">
        <span>{d.reference}</span>
        <span className="num">
          {d.accepted_start === null ? 'Any time' : windowLabel(d.accepted_start, d.accepted_end)}
        </span>
      </span>
      <strong>{d.customer_name}</strong>
      <span className="card-place">
        {d.address}, {d.neighborhood} · {d.driver.city}
      </span>
      {tagsOf(d).length > 0 && (
        <span className="tags">
          {tagsOf(d).map((t) => (
            <span key={t.text} className={`pill ${t.tone ?? ''}`}>
              {t.text}
            </span>
          ))}
        </span>
      )}
      <span className="card-foot">
        <span>{lines ? `${lines} note line${lines === 1 ? '' : 's'}` : 'No note'}</span>
        <span className="avatar" title={`Driver: ${driver}`}>
          {initials(driver)}
        </span>
      </span>
    </button>
  );
}

/** Deliveries as cards in stage columns, like a kanban view. */
export default function Board({
  deliveries,
  onOpen,
}: {
  deliveries: Delivery[];
  onOpen: (id: string) => void;
}) {
  return (
    <div className="kanban">
      {STAGES.map((stage) => {
        // Late deliveries first within each column; otherwise keep route order.
        const items = deliveries
          .filter((d) => stageOf(d) === stage.id)
          .sort((a, b) => Number(Boolean(b.late)) - Number(Boolean(a.late)));
        return (
          <section
            key={stage.id}
            className={`kcol ${stage.id === 'to_approve' ? 'todo' : ''}`}
            aria-label={stage.label}
          >
            <h2 className="kcol-head">
              {stage.label}
              <span>{items.length}</span>
            </h2>
            {items.map((d) => (
              <DeliveryCard key={d.id} delivery={d} onOpen={() => onOpen(d.id)} />
            ))}
          </section>
        );
      })}
    </div>
  );
}
