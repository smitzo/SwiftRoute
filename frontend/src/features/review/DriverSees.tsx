import { windowLabel } from '../../lib/api';
import type { Delivery, Fact } from '../../types/delivery';
import { factLabels } from './Proposals';

/** What the driver's stop list will show: confirmed facts only, and what is still waiting. */
export default function DriverSees({ delivery, facts }: { delivery: Delivery; facts: Fact[] }) {
  const items = delivery.driver_note ? delivery.driver_note.split(' · ') : [];
  const waiting = [
    ...new Set(
      facts
        .filter((f) => f.kind !== 'question' && ['proposed', 'invalid'].includes(f.state))
        .map((f) => factLabels[f.kind].toLowerCase()),
    ),
  ];
  if (
    delivery.window_requests.some((w) => w.state === 'pending') &&
    !waiting.includes('delivery time')
  )
    waiting.push('delivery time');
  return (
    <section className="panel" aria-labelledby="driver-sees-heading">
      <div className="panel-heading">
        <h2 id="driver-sees-heading">Driver sees</h2>
        <span className="counter">Confirmed only</span>
      </div>
      <div className="section-body">
        <div className="driver-sees">
          <span className="label num">
            {delivery.reference} · {windowLabel(delivery.accepted_start, delivery.accepted_end)}
          </span>
          {items.length ? (
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">No extra instructions confirmed yet.</p>
          )}
          {waiting.length > 0 && (
            <p className="withheld">Waiting for staff: {waiting.join(', ')}.</p>
          )}
        </div>
      </div>
    </section>
  );
}
