import { ProductBrand, Queue, OriginalReply, Facts, DriverNote, ShiftHeader } from './PreviewParts';
import type { Preview } from './usePreview';
import type { DirectionId } from './data';

function Ledger({ p }: { p: Preview }) {
  return (
    <div className="ds-ledger">
      <header className="ds-product-header">
        <ProductBrand />
        <span className="ds-kicker">DAILY MANIFEST / PUNE</span>
      </header>
      <ShiftHeader p={p} />
      <div className="ds-ledger-body">
        <Queue p={p} />
        <main className="ds-workpaper">
          <OriginalReply p={p} />
          <Facts p={p} />
        </main>
        <aside>
          <DriverNote p={p} />
        </aside>
      </div>
      <footer className="ds-product-footer">
        <span>SwiftRoute Logistics / Operations</span>
        <span>Read the reply. Confirm the detail. Keep the visit moving.</span>
      </footer>
    </div>
  );
}

function Signal({ p }: { p: Preview }) {
  return (
    <div className="ds-signal">
      <header className="ds-product-header">
        <ProductBrand />
        <span className="ds-kicker">OPERATIONS / PUNE</span>
      </header>
      <div className="ds-signal-title">
        <h1>
          Delivery
          <br />
          <span>control.</span>
        </h1>
        <div>
          <strong>
            Clear instructions.
            <br />
            Better arrivals.
          </strong>
          <p>
            {p.order.length} stops on today’s manifest.
            <br />
            {p.pendingCount} await a review decision.
          </p>
        </div>
      </div>
      <div className="ds-signal-strip">
        <span>SELECTED DELIVERY</span>
        <strong>{p.stop.id}</strong>
        <span>
          {p.stop.name} / {p.stop.area}
        </span>
        <span className="ds-signal-time">{p.window}</span>
      </div>
      <div className="ds-signal-body">
        <aside>
          <Queue p={p} />
        </aside>
        <main>
          <OriginalReply p={p} />
          <Facts p={p} />
        </main>
        <aside>
          <DriverNote p={p} />
        </aside>
      </div>
    </div>
  );
}

function Night({ p }: { p: Preview }) {
  return (
    <div className="ds-night">
      <header className="ds-product-header">
        <ProductBrand />
        <div className="ds-night-nav">
          <span className="is-current">Delivery desk</span>
          <span>Pune / Ravi Patil</span>
          <span>09:00–18:00</span>
        </div>
      </header>
      <div className="ds-night-title">
        <div>
          <span className="ds-kicker">SHIFT WORKSPACE</span>
          <h1>Keep the next stop clear.</h1>
        </div>
        <div className="ds-night-counter">
          <strong>{p.pendingCount}</strong>
          <span>
            stops need
            <br />
            review
          </span>
        </div>
      </div>
      <div className="ds-night-body">
        <aside>
          <Queue p={p} />
        </aside>
        <main>
          <div className="ds-console-heading">
            <span>
              {p.stop.id} / {p.stop.name}
            </span>
            <span>CASE REVIEW</span>
          </div>
          <div className="ds-console-columns">
            <OriginalReply p={p} />
            <Facts p={p} />
          </div>
          <DriverNote p={p} />
        </main>
      </div>
      <footer className="ds-product-footer">
        <span>Original message → reviewed instruction</span>
        <span>Fictional sample workspace</span>
      </footer>
    </div>
  );
}

function Field({ p }: { p: Preview }) {
  return (
    <div className="ds-field">
      <header className="ds-product-header">
        <ProductBrand />
        <span className="ds-kicker">THE DELIVERY NOTEBOOK</span>
      </header>
      <div className="ds-field-title">
        <span className="ds-kicker">PUNE, TODAY</span>
        <h1>
          A little clarity
          <br />
          before the doorstep.
        </h1>
        <p>Customer replies, carefully carried forward.</p>
      </div>
      <div className="ds-field-body">
        <aside>
          <Queue p={p} />
          <p className="ds-field-margin">
            The original words matter.
            <br />
            Keep the conditions with the instruction.
          </p>
        </aside>
        <main>
          <OriginalReply p={p} />
          <Facts p={p} />
        </main>
        <aside>
          <DriverNote p={p} />
        </aside>
      </div>
      <footer className="ds-product-footer">
        <span>SwiftRoute / Daily correspondence</span>
        <span>{p.order.length} stops, one shared record at a time.</span>
      </footer>
    </div>
  );
}

function Board({ p }: { p: Preview }) {
  return (
    <div className="ds-board">
      <header className="ds-board-header">
        <ProductBrand />
        <div>
          <span className="ds-kicker">PUNE / DAY SHIFT</span>
          <strong>
            The delivery
            <br />
            work board.
          </strong>
        </div>
        <div className="ds-board-summary">
          <span>{p.order.length} stops</span>
          <span>{p.pendingCount} need review</span>
          <span>Ravi Patil</span>
        </div>
      </header>
      <div className="ds-board-lanes">
        <section className="ds-board-lane">
          <div className="ds-lane-heading">
            <h1>On the list</h1>
            <span>{p.order.length}</span>
          </div>
          <Queue p={p} />
        </section>
        <section className="ds-board-lane">
          <div className="ds-lane-heading">
            <h2>In their words</h2>
            <span>{p.stop.id}</span>
          </div>
          <OriginalReply p={p} />
          <Facts p={p} />
        </section>
        <section className="ds-board-lane">
          <div className="ds-lane-heading">
            <h2>Ready for the driver</h2>
            <span>
              <span className="ds-lane-check">✓</span>
            </span>
          </div>
          <DriverNote p={p} />
        </section>
      </div>
      <footer className="ds-product-footer">
        <span>SwiftRoute Logistics</span>
        <span>Confirm the facts, then carry them forward.</span>
      </footer>
    </div>
  );
}

const layouts = { ledger: Ledger, signal: Signal, night: Night, field: Field, board: Board };
export default function OperationsPreview({
  direction,
  p,
}: {
  direction: DirectionId;
  p: Preview;
}) {
  const Layout = layouts[direction];
  return <Layout p={p} />;
}
