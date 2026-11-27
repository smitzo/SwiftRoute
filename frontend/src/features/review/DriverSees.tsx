import type { Delivery, Fact } from '../../types/delivery';
import { factLabels, openFacts } from './Proposals';

/** A preview of the driver's page: confirmed instructions only. */
export default function DriverSees({ delivery, facts }: { delivery: Delivery; facts: Fact[] }) {
  const items = delivery.driver_note ? delivery.driver_note.split(' · ') : [];
  const waiting = [...new Set(openFacts(facts).map((f) => factLabels[f.kind].toLowerCase()))];
  return (
    <section className="case-section" aria-labelledby="driver-sees-heading">
      <h2 id="driver-sees-heading" className="label">
        Driver will see
      </h2>
      <div className="driver-sees">
        {items.length ? (
          <ul>
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="muted">No instructions yet. Confirm facts above to add them.</p>
        )}
        {waiting.length > 0 && <p className="withheld">Not yet confirmed: {waiting.join(', ')}.</p>}
      </div>
    </section>
  );
}
