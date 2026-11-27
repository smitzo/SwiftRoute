import { useState } from 'react';
import { CheckCheck, MessageSquare, Truck } from 'lucide-react';
import Brand from '../components/Brand';
import { api, errorText } from '../lib/api';
import type { Example } from '../types/delivery';

export default function Landing() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function start() {
    setBusy(true);
    setError('');
    try {
      const example = await api<Example>('/api/examples', undefined, {});
      window.location.assign('/operations#' + encodeURIComponent(example.staff_token));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <div className="landing">
      <header className="landing-header">
        <Brand />
        <div className="actions">
          <a className="btn btn-outline btn-small" href="/designs">
            Compare five UI directions
          </a>
          <span className="badge">Synthetic demo</span>
        </div>
      </header>
      <main className="landing-main">
        <div className="landing-copy">
          <span className="eyebrow">BEFORE THE NEXT DELIVERY</span>
          <h1>
            Turn replies into
            <br />
            <span>confirmed instructions.</span>
          </h1>
          <p className="intro">
            When calls don’t get through, keep the conversation moving. Collect a reply, review the
            evidence, and give your driver a clear next step.
          </p>
          <button className="btn btn-primary btn-large" onClick={start} disabled={busy}>
            {busy ? 'Opening your delivery desk…' : 'Open delivery desk'}
          </button>
          <p className="fine-print">No account. Eight fictional stops. A fresh example for you.</p>
          {error && (
            <p className="notice notice-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="landing-example">
          <div className="example-heading">
            <span className="badge badge-dark">A REALISTIC REPLY</span>
            <span className="mono">SR-142</span>
          </div>
          <blockquote>
            “cant pick calls till 3, in meetings. after 6 is better. tower B east gate, reception
            can take it if im not there”
          </blockquote>
          <div className="example-foot">
            <MessageSquare size={18} />
            <span>One message. Several details that need the right meaning.</span>
          </div>
        </div>
        <div className="workflow">
          <section>
            <MessageSquare />
            <h2>Customers reply naturally</h2>
            <p>A delivery link or a message pasted from an existing conversation.</p>
          </section>
          <section>
            <CheckCheck />
            <h2>Staff confirm the facts</h2>
            <p>AI proposes. Each fact has a source quote. You decide what is accepted.</p>
          </section>
          <section>
            <Truck />
            <h2>Drivers see what matters</h2>
            <p>Confirmed instructions on their stop list. No automatic reshuffling.</p>
          </section>
        </div>
      </main>
      <footer className="landing-footer">
        <span>SwiftRoute Logistics · Fictional recruitment exercise</span>
        <span>No real deliveries or messages are sent.</span>
      </footer>
    </div>
  );
}
