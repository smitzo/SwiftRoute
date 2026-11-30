import { useState, type FormEvent } from 'react';
import Brand from '../components/Brand';
import TestGuide from '../features/account/TestGuide';
import { signIn, signUp } from '../lib/account';
import { api, errorText } from '../lib/api';
import {
  clearSession,
  readSession,
  roleLabels,
  roleLink,
  saveSession,
  type Role,
} from '../lib/demoSession';
import type { Example } from '../types/delivery';

const roles: { id: Role; title: string; text: string }[] = [
  {
    id: 'dispatcher',
    title: 'Demo dispatcher',
    text: 'The office: see replies, approve what the driver should know, agree times.',
  },
  {
    id: 'driver',
    title: 'Demo driver',
    text: 'The phone in the van: today’s stops, approved notes, Delivered.',
  },
  {
    id: 'customer',
    title: 'Demo customer',
    text: 'The link in the morning message: reply in your own words, pick a time.',
  },
];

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
  const [name, setName] = useState(saved?.name ?? '');
  const [busy, setBusy] = useState<Role | null>(null);
  const [error, setError] = useState('');
  async function start(role: Role) {
    setBusy(role);
    setError('');
    try {
      const clean = name.trim();
      const example = await api<Example>('/api/examples', undefined, {
        name: clean || null,
        role,
      });
      const session = saveSession(example, clean, role);
      if (role === 'dispatcher') {
        // The office should open with real work on it: load the six sample replies, which the
        // server reads in the background. A failure here only means an emptier board.
        await api('/api/operations/demo-replies', example.staff_token, {}).catch(() => null);
      }
      window.location.assign(roleLink(session, role));
    } catch (e) {
      setError(errorText(e));
      setBusy(null);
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
          <section className="signup" aria-labelledby="signup-heading">
            <h2 id="signup-heading">Or open a ready-made day</h2>
            <label>
              Your name <small>optional, used only in this demo</small>
              <input
                value={name}
                maxLength={60}
                autoComplete="name"
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya"
              />
            </label>
            <div className="role-buttons">
              {roles.map((r) => (
                <button
                  key={r.id}
                  className={`role-button ${r.id === 'dispatcher' ? 'main' : ''}`}
                  disabled={busy !== null}
                  onClick={() => void start(r.id)}
                >
                  <strong>{busy === r.id ? 'Opening…' : r.title}</strong>
                  <span>{r.text}</span>
                </button>
              ))}
            </div>
            <p className="fine-print">
              No password. Each start creates a fresh day of eight fictional deliveries in Pune,
              with your name in the role you pick. You can switch roles from any page.
            </p>
            {saved && (
              <p className="resume">
                Continue as {saved.name || 'guest'} ({roleLabels[saved.role]}):{' '}
                <a href={roleLink(saved, saved.role)}>open</a> ·{' '}
                <button
                  className="text-button"
                  onClick={() => {
                    clearSession();
                    window.location.reload();
                  }}
                >
                  forget
                </button>
              </p>
            )}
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
