import { useState } from 'react';
import Brand from '../components/Brand';
import { api, errorText } from '../lib/api';
import type { Example } from '../types/delivery';

const steps = [
  {
    title: 'The customer replies',
    text: 'From the link in the morning message, in their own words. Staff can also paste a WhatsApp or SMS reply.',
  },
  {
    title: 'Staff confirm each fact',
    text: 'Each proposal quotes the reply exactly. Staff confirm, correct or reject it, one fact at a time.',
  },
  {
    title: 'The driver sees confirmed facts',
    text: 'Only confirmed instructions reach the stop list, and the driver’s order never changes on its own.',
  },
];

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
      <header className="landing-bar">
        <Brand />
        <span className="chip chip-plain">Demo with fictional deliveries</span>
      </header>
      <main className="landing-main">
        <section className="landing-copy">
          <h1>Get the customer’s answer without a phone call.</h1>
          <p>
            SwiftRoute reads free-text replies about a delivery, proposes the facts in them with the
            exact words as evidence, and puts only what staff confirm in front of the driver.
          </p>
          <div className="actions">
            <button className="btn btn-primary btn-large" onClick={start} disabled={busy}>
              {busy ? 'Opening the desk…' : 'Open the delivery desk'}
            </button>
          </div>
          <p className="fine-print">
            No account needed. Each visit creates a fresh day of eight fictional stops in Pune, with
            links to the driver’s and customers’ pages from the desk.
          </p>
          {error && (
            <div className="notice notice-error" role="alert">
              {error}
            </div>
          )}
        </section>
        <figure className="landing-sample" aria-label="Example reply and the resulting driver note">
          <div className="sample-reply">
            <span className="label">
              Reply to <span className="num">SR-142</span> · 08:42
            </span>
            <p>
              <mark>cant pick calls till 3</mark>, in meetings. <mark>after 6 is better</mark>.{' '}
              <mark>tower B east gate</mark>, <mark>reception can take it if im not there</mark>
            </p>
          </div>
          <div className="sample-note">
            <span className="label">Driver sees, once confirmed</span>
            <ul>
              <li>Tower B, east gate</li>
              <li>If absent, reception may receive</li>
              <li>No calls before 15:00</li>
            </ul>
            <p className="fine-print">
              “After 6” is outside the 18:00 shift end, so it waits for an agreed window.
            </p>
          </div>
        </figure>
      </main>
      <section className="landing-steps" aria-label="How it works">
        <ol>
          {steps.map((s, i) => (
            <li key={s.title}>
              <span className="num">{i + 1}</span>
              <div>
                <h2>{s.title}</h2>
                <p>{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <footer className="landing-foot">
        SwiftRoute is a fictional courier. No real deliveries, calls or messages are made.
      </footer>
    </div>
  );
}
