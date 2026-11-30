import { useState, type FormEvent } from 'react';
import Brand from '../components/Brand';
import TestGuide from '../features/account/TestGuide';
import { signIn, signUp } from '../lib/account';
import DemoViews from '../components/DemoViews';
import { errorText } from '../lib/api';
import { readSession, roleLink, startDemo } from '../lib/demoSession';

/** Sign in or sign up with an email; the email is the person in every role. */
function EmailAccess() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await (mode === 'signin' ? signIn(email) : signUp(email, name));
      window.location.assign('/');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  return (
    <section className="signup" aria-labelledby="email-heading">
      <h2 id="email-heading">Use your email</h2>
      <div className="switcher mode-switch" role="group" aria-label="Sign in or sign up">
        <button type="button" aria-pressed={mode === 'signin'} onClick={() => setMode('signin')}>
          Sign in
        </button>
        <button type="button" aria-pressed={mode === 'signup'} onClick={() => setMode('signup')}>
          Create account
        </button>
      </div>
      <form className="email-form" onSubmit={(e) => void submit(e)}>
        <label>
          Email
          <input
            type="email"
            required
            maxLength={254}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="office@example.com"
          />
        </label>
        {mode === 'signup' && (
          <label>
            Your name
            <input
              required
              maxLength={80}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Priya"
            />
          </label>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <p className="fine-print">
        Email only, no password: this is a demo. The same email is your office, your route and your
        deliveries. Use a made-up address; anyone who types it sees what belongs to it.
      </p>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
    </section>
  );
}

export default function Landing() {
  const saved = readSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One demo day for all three views, opened in the office.
  async function start() {
    setBusy(true);
    setError('');
    try {
      const session = await startDemo();
      window.location.assign(roleLink(session, 'dispatcher'));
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
            Customers reply in their own words. SwiftRoute suggests what the driver should know,
            with the customer’s exact words as evidence, and only what the office approves reaches
            the driver.
          </p>
          <figure className="landing-sample" aria-label="Example reply and the resulting note">
            <div className="sample-reply">
              <span className="label">
                Reply to <span className="num">SR-142</span>
              </span>
              <p>
                <mark>cant pick calls till 3</mark>, in meetings.{' '}
                <mark>after 6 is better for the delivery</mark>. <mark>tower B east gate</mark>,{' '}
                <mark>reception can take it if im not there</mark>
              </p>
            </div>
            <div className="sample-note">
              <span className="label">Driver’s note, once approved</span>
              <ul>
                <li>No calls before 15:00</li>
                <li>Tower B, east gate</li>
                <li>Reception may receive if she is out</li>
              </ul>
            </div>
          </figure>
        </section>

        <div className="landing-side">
          <EmailAccess />
          <section className="signup" aria-labelledby="demo-heading">
            <h2 id="demo-heading">Interactive demo</h2>
            <p className="muted">
              One fictional day: 18 deliveries in Pune, Mumbai and Bengaluru, with six customer
              replies arriving. Switch between three views of the same day.
            </p>
            {saved ? (
              <>
                <DemoViews session={saved} />
                <button className="text-button" disabled={busy} onClick={() => void start()}>
                  {busy ? 'Preparing a new day…' : 'Start a new demo day'}
                </button>
              </>
            ) : (
              <button className="btn btn-primary" disabled={busy} onClick={() => void start()}>
                {busy ? 'Preparing your demo day…' : 'Start interactive demo'}
              </button>
            )}
            <p className="fine-print">
              No sign-in. The dispatcher, driver and customer views always show the same day, so
              what you approve in one appears in the others.
            </p>
            {error && (
              <div className="notice notice-error" role="alert">
                {error}
              </div>
            )}
          </section>
        </div>
      </main>
      <TestGuide />
      <footer className="landing-foot">
        SwiftRoute is a fictional courier. No real deliveries, calls or messages are made.
      </footer>
    </div>
  );
}
