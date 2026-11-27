import { useEffect, useState } from 'react';
import { ClipboardList, LayoutGrid, Smartphone } from 'lucide-react';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { directions } from './data';
import type { DirectionId } from './data';
import { usePreview } from './usePreview';
import { CustomerNotice, PreviewReset } from './PreviewParts';
import OperationsPreview from './Layouts';
import './studio.css';

function Miniature({ id }: { id: DirectionId }) {
  return (
    <div className={`ds-mini ds-mini-${id}`} aria-hidden="true">
      <div className="ds-mini-top">
        <strong>SwiftRoute</strong>
        <span>DELIVERY DESK</span>
      </div>
      <div className="ds-mini-title">
        {id === 'field' ? (
          <>
            A little clarity
            <br />
            before the doorstep.
          </>
        ) : id === 'signal' ? (
          <>
            Delivery
            <br />
            control.
          </>
        ) : id === 'night' ? (
          'Keep the next stop clear.'
        ) : id === 'board' ? (
          <>
            The delivery
            <br />
            work board.
          </>
        ) : (
          'Today’s dispatch.'
        )}
      </div>
      <div className="ds-mini-content">
        <div className="ds-mini-queue">
          <span>SR-142 · Anaya Shah</span>
          <span>SR-143 · Dev Mehta</span>
          <span>SR-146 · Mira Sen</span>
        </div>
        <div className="ds-mini-message">
          <small>ORIGINAL REPLY</small>
          <p>cant pick calls till 3, in meetings. after 6 is better. tower B east gate…</p>
          <div>
            <span>Tower B · east gate</span>
            <b>Confirm</b>
          </div>
          <div>
            <span>Reception, if absent</span>
            <b>Confirm</b>
          </div>
        </div>
        <div className="ds-mini-note">
          <small>DRIVER’S COPY</small>
          <strong>10:00–11:00</strong>
          <p>Confirmed instructions only.</p>
        </div>
      </div>
    </div>
  );
}

function Gallery() {
  return (
    <div className="ds-gallery">
      <header className="ds-gallery-header">
        <a href="/" className="ds-gallery-wordmark">
          SwiftRoute<span>DESIGN STUDIO</span>
        </a>
        <a href="/">Open the live workflow</a>
      </header>
      <main>
        <div className="ds-gallery-intro">
          <span className="ds-kicker">FIVE DIRECTIONS / ONE DELIVERY WORKFLOW</span>
          <h1>Which desk feels right?</h1>
          <p>
            Five working visual previews, using the same fictional reply and delivery facts. Open a
            direction, confirm a fact, then switch to its customer view.
          </p>
          <span className="ds-gallery-note">
            These are design demonstrations. They do not make AI calls or change live delivery
            records.
          </span>
        </div>
        <div className="ds-gallery-grid">
          {directions.map((direction) => (
            <a className="ds-direction-card" key={direction.id} href={`/designs/${direction.id}`}>
              <Miniature id={direction.id} />
              <div className="ds-direction-copy">
                <div className="ds-direction-name">
                  <h2>{direction.name}</h2>
                  <div className="ds-swatches">
                    {direction.colors.map((color) => (
                      <span key={color} style={{ background: color }} />
                    ))}
                  </div>
                </div>
                <span className="ds-direction-style">{direction.style}</span>
                <p>{direction.description}</p>
                <span className="ds-open-direction">Explore this direction</span>
              </div>
            </a>
          ))}
        </div>
      </main>
      <footer className="ds-gallery-footer">
        The current application stays as it is until you choose a final direction.
      </footer>
    </div>
  );
}

export default function DesignStudio() {
  const id = window.location.pathname.split('/')[2] as DirectionId;
  const direction = directions.find((item) => item.id === id);
  const [view, setView] = useState<'operations' | 'customer'>(() =>
    new URLSearchParams(window.location.search).get('view') === 'customer'
      ? 'customer'
      : 'operations',
  );
  const p = usePreview();
  useEffect(() => {
    document.title = direction
      ? `${direction.name} · SwiftRoute UI preview`
      : 'Five UI directions · SwiftRoute';
  }, [direction]);
  function changeView(next: 'operations' | 'customer') {
    setView(next);
    const url = new URL(window.location.href);
    url.searchParams.set('view', next);
    window.history.replaceState(null, '', url);
  }
  if (!direction)
    return (
      <div className="design-studio">
        <Gallery />
      </div>
    );
  return (
    <div className="design-studio">
      <header className="ds-studio-toolbar">
        <a className="ds-back" href="/designs">
          <LayoutGrid size={16} />
          All five designs
        </a>
        <nav aria-label="UI directions">
          {directions.map((item) => (
            <a
              href={`/designs/${item.id}?view=${view}`}
              key={item.id}
              aria-current={id === item.id ? 'page' : undefined}
            >
              {item.name}
            </a>
          ))}
        </nav>
        <a href="/" className="ds-live-link">
          Live workflow
        </a>
      </header>
      <div className="ds-preview-tools">
        <div>
          <strong>{direction.name}</strong>
          <span>{direction.style}</span>
        </div>
        <div className="ds-view-switch" aria-label="Preview screen">
          <button aria-pressed={view === 'operations'} onClick={() => changeView('operations')}>
            <ClipboardList size={15} />
            Operations
          </button>
          <button aria-pressed={view === 'customer'} onClick={() => changeView('customer')}>
            <Smartphone size={15} />
            Customer
          </button>
        </div>
        <PreviewReset p={p} />
      </div>
      <p className="ds-preview-disclosure">
        Fictional design preview · Local sample interactions only · No AI calls or live writes
      </p>
      <div className={`ds-concept ds-theme-${id}`}>
        {view === 'customer' ? (
          <CustomerNotice p={p} />
        ) : (
          <OperationsPreview direction={id} p={p} />
        )}
      </div>
      <footer className="ds-studio-footer">
        <strong>Try it:</strong> select another stop, confirm an entrance or receiver, and watch the
        driver’s copy update. Request a window in the customer view after offering one in
        operations.
      </footer>
    </div>
  );
}
