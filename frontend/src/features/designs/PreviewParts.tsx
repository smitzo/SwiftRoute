import {
  Check,
  CheckCheck,
  Clock3,
  MapPin,
  MessageSquare,
  PhoneOff,
  RotateCcw,
} from 'lucide-react';
import { sampleStops } from './data';
import type { Preview } from './usePreview';

export function ProductBrand() {
  return (
    <div className="ds-brand">
      <span className="ds-brand-symbol" aria-hidden="true">
        S<span>R</span>
      </span>
      <span>
        SwiftRoute<small>DELIVERY COORDINATION</small>
      </span>
    </div>
  );
}

export function Queue({ p }: { p: Preview }) {
  return (
    <section className="ds-queue ds-section">
      <div className="ds-section-heading">
        <h2>Today’s stops</h2>
        <span className="ds-count">{p.order.length}</span>
      </div>
      <div className="ds-queue-rows">
        {p.order.map((id, i) => {
          const stop = sampleStops.find((item) => item.id === id)!;
          return (
            <button
              className={`ds-stop ${id === p.selected ? 'is-selected' : ''}`}
              key={id}
              onClick={() => p.setSelected(id)}
              aria-current={id === p.selected ? 'true' : undefined}
            >
              <span className="ds-stop-position">{i + 1}</span>
              <span className="ds-stop-body">
                <span className="ds-stop-ref">
                  {stop.id}
                  <span>{stop.area}</span>
                </span>
                <strong>{stop.name}</strong>
                <span className="ds-stop-time">{p.windowFor(id)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="ds-queue-footer">
        <p>Ravi Patil · Pune</p>
        <span>Shift 09:00–18:00</span>
        <button
          className="ds-text-button"
          disabled={p.order[p.order.length - 1] === p.selected}
          onClick={p.moveLater}
        >
          Move selected stop later
        </button>
      </div>
    </section>
  );
}

export function OriginalReply({ p }: { p: Preview }) {
  return (
    <section className="ds-source ds-section">
      <div className="ds-section-heading">
        <h2>
          <MessageSquare size={16} />
          Original reply
        </h2>
        <span className="ds-tag">Customer link</span>
      </div>
      <blockquote>“{p.stop.message}”</blockquote>
      <div className="ds-source-caption">
        <span>Fictional sample · this delivery</span>
        <span>09:12</span>
      </div>
      {p.reply && (
        <div className="ds-new-reply">
          <strong>Additional preview reply</strong>
          <p>{p.reply}</p>
          <small>Text only. No AI extraction has run on this reply.</small>
        </div>
      )}
    </section>
  );
}

export function Facts({ p }: { p: Preview }) {
  return (
    <section className="ds-facts ds-section">
      <div className="ds-section-heading">
        <h2>Review the details</h2>
        <span className="ds-tag">{p.pending.length} pending</span>
      </div>
      <p className="ds-explainer">
        Illustrative suggestions for the fixed sample above. Confirm each detail separately.
      </p>
      <div className="ds-fact-rows">
        {p.stop.facts.map((fact) => {
          const state = p.decision(fact.id);
          return (
            <article
              key={fact.id}
              className={`ds-fact ${state ? 'is-' + state : ''} ${fact.warning ? 'has-warning' : ''}`}
            >
              <div className="ds-fact-kind">
                <span>{fact.kind}</span>
                {state && (
                  <span className={`ds-state ${state}`}>
                    {state === 'confirmed' && <Check size={13} />}
                    {state}
                  </span>
                )}
              </div>
              <h3>{fact.label}</h3>
              <p className="ds-evidence">
                <span>FROM REPLY</span>“{fact.quote}”
              </p>
              {fact.warning && (
                <p className="ds-warning">
                  <Clock3 size={15} />
                  {fact.warning}
                </p>
              )}
              {!state && (
                <div className="ds-fact-actions">
                  {fact.warning ? (
                    <button className="ds-button ds-button-secondary" onClick={p.offerWindows}>
                      {p.clarifying ? 'Windows offered on customer view' : 'Ask for a window'}
                    </button>
                  ) : (
                    <button
                      className="ds-button"
                      onClick={() => p.setDecision(fact.id, 'confirmed')}
                    >
                      <Check size={14} />
                      Confirm
                    </button>
                  )}
                  <button
                    className="ds-text-button"
                    onClick={() => p.setDecision(fact.id, 'rejected')}
                  >
                    Reject
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function DriverNote({ p }: { p: Preview }) {
  return (
    <section className="ds-driver-note ds-section">
      <div className="ds-section-heading">
        <h2>
          <CheckCheck size={17} />
          Driver’s copy
        </h2>
        <span className="ds-tag">Confirmed</span>
      </div>
      <div className="ds-delivery-id">
        <span>{p.stop.id}</span>
        <strong>{p.stop.name}</strong>
      </div>
      <p className="ds-address">
        <MapPin size={15} />
        {p.stop.address}
      </p>
      <div className="ds-driver-window">
        <span>ACCEPTED WINDOW</span>
        <strong>{p.window}</strong>
      </div>
      <div className={`ds-note-content ${p.note ? '' : 'is-empty'}`}>
        {p.note || 'Confirm a detail to see it appear in the driver’s note.'}
      </div>
      <p className="ds-note-caption">
        {p.confirmed.length} confirmed {p.confirmed.length === 1 ? 'detail' : 'details'} · pending
        facts stay off this copy.
      </p>
      {p.request && (
        <div className="ds-window-review">
          <span className="ds-tag">Customer requested {p.request}</span>
          <p>Current accepted window stays {p.window} until you accept.</p>
          <button className="ds-button" onClick={p.acceptWindow}>
            Accept requested window
          </button>
        </div>
      )}
      <div className="ds-note-foot">
        <PhoneOff size={14} />
        <span>A phone call is not needed to leave instructions.</span>
      </div>
    </section>
  );
}

export function ShiftHeader({ p }: { p: Preview }) {
  return (
    <div className="ds-shift-header">
      <div>
        <span className="ds-kicker">PUNE / DELIVERY DESK</span>
        <h1>
          Today’s dispatch<span>.</span>
        </h1>
      </div>
      <div className="ds-day-label">
        <strong>
          {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
        </strong>
        <span>
          {p.order.length} stops · {p.pendingCount} need review
        </span>
      </div>
    </div>
  );
}

export function CustomerNotice({ p }: { p: Preview }) {
  return (
    <div className="ds-customer">
      <header className="ds-customer-header">
        <ProductBrand />
        <span className="ds-tag">Delivery notice</span>
      </header>
      <div className="ds-customer-body">
        <div className="ds-customer-intro">
          <span className="ds-kicker">
            {p.stop.id} / {p.stop.area}, Pune
          </span>
          <h1>Hello, {p.stop.name.split(' ')[0]}.</h1>
          <p>
            Can’t take a call?
            <br />
            Leave a note for your delivery team.
          </p>
        </div>
        <section className="ds-customer-ticket">
          <div>
            <span>YOUR CURRENT WINDOW</span>
            <strong>{p.window}</strong>
          </div>
          <div>
            <span>DELIVERY ADDRESS</span>
            <p>{p.stop.address}</p>
          </div>
          {p.note && (
            <div className="ds-customer-confirmed">
              <span>CONFIRMED FOR YOUR DRIVER</span>
              <p>{p.note}</p>
            </div>
          )}
        </section>
        {p.clarifying && (
          <section className="ds-customer-windows">
            <h2>Which time works for you?</h2>
            <p>Your choice will wait for staff confirmation.</p>
            <div>
              {['14:00–15:00', '16:00–17:00', '17:00–18:00'].map((value) => (
                <button
                  className={`ds-button ds-button-secondary ${p.request === value ? 'is-requested' : ''}`}
                  key={value}
                  onClick={() => p.requestWindow(value)}
                >
                  {value}
                  {p.request === value && <Check size={14} />}
                </button>
              ))}
            </div>
            {p.request && (
              <p className="ds-request-status">
                Requested {p.request}. Switch to operations to accept it.
              </p>
            )}
          </section>
        )}
        <form
          className="ds-customer-form"
          onSubmit={(e) => {
            e.preventDefault();
            p.saveReply();
          }}
        >
          <label htmlFor="preview-reply">What should your driver know?</label>
          <p>Availability, an entrance, or who can receive the parcel. Write it your way.</p>
          <textarea
            id="preview-reply"
            rows={4}
            maxLength={2000}
            value={p.draft}
            onChange={(e) => p.setDraft(e.target.value)}
            placeholder="I’m in meetings until 3. Please use the east gate…"
          />
          <div className="ds-compose-foot">
            <span>Fictional preview · {p.draft.length}/2000</span>
            <button className="ds-button" disabled={!p.draft.trim()} type="submit">
              Save preview reply
            </button>
          </div>
          {p.reply && (
            <p className="ds-reply-saved" role="status">
              Saved in this preview: “{p.reply}” No AI call or live submission was made.
            </p>
          )}
        </form>
        <footer className="ds-customer-footer">
          SwiftRoute Logistics · Fictional design preview
        </footer>
      </div>
    </div>
  );
}

export function PreviewReset({ p }: { p: Preview }) {
  return (
    <button className="ds-text-button" onClick={p.reset}>
      <RotateCcw size={14} />
      Reset sample
    </button>
  );
}
