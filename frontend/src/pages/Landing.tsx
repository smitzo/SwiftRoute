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
        Email only, no password: this is a demo. The same email is your deliveries, your route and
        your office. Use a made-up address; anyone who types it sees what belongs to it.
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
          <h1>Catch failed deliveries before the van leaves.</h1>
          <p>
            Customers answer the morning message in their own words, in any language. SwiftRoute’s
            AI reads every reply and turns it into times and instructions that are checked against
            the booked slot and the driver’s shift. The office sees only the deliveries that need a
            decision, and the driver gets one clean line per stop.
          </p>
          <figure className="landing-sample" aria-label="A reply and what SwiftRoute makes of it">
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
              <span className="label">What SwiftRoute sees</span>
              <ul className="sample-checks">
                <li className="fail">
                  <b>Would fail</b>
                  <span>
                    Delivery after 18:00, but Ravi’s shift ends at 18:00. The office offers times.
                  </span>
                </li>
                <li>
                  <b>Driver’s note</b>
                  <span>No calls before 15:00</span>
                </li>
                <li>
                  <b>Driver’s note</b>
                  <span>Tower B, east gate</span>
                </li>
                <li>
                  <b>Driver’s note</b>
                  <span>Reception may receive if she is out</span>
                </li>
              </ul>
            </div>
          </figure>
          <p className="landing-why">
            <strong>Why AI?</strong> A driver could read this reply, but only at the door, once the
            visit has already failed. Read at 9:00 and turned into times and conditions that can be
            checked, hundreds of replies in Hinglish, Marathi or English fix the route before it
            starts.
          </p>
        </section>

        <div className="landing-side">
          <section className="signup" aria-labelledby="demo-heading">
            <h2 id="demo-heading">Try it in two minutes</h2>
            <ol className="landing-steps">
              <li>See what the AI caught in six customer replies</li>
              <li>Fix a delivery that would fail</li>
              <li>Open the driver’s view of the same route</li>
            </ol>
            {saved ? (
              <>
                <DemoViews session={saved} />
                <button className="text-button" disabled={busy} onClick={() => void start()}>
                  {busy ? 'Preparing a new day…' : 'Start a new demo day'}
                </button>
              </>
            ) : (
              <button
                className="btn btn-primary btn-large"
                disabled={busy}
                onClick={() => void start()}
              >
                {busy ? 'Preparing your demo day…' : 'Start the demo'}
              </button>
            )}
            <a className="btn" href="#tour">
              Watch the 90-second tour
            </a>
            <p className="fine-print">
              No sign-in. One fictional route of 8 stops in Pune, already under way; the customer,
              driver and dispatcher views share it.
            </p>
            {error && (
              <div className="notice notice-error" role="alert">
                {error}
              </div>
            )}
          </section>
        </div>
      </main>
      <section className="tour" id="tour" aria-labelledby="tour-heading">
        <h2 id="tour-heading">The demo in 90 seconds</h2>
        <video
          controls
          playsInline
          preload="none"
          poster="/media/tour-poster.jpg"
          width={1280}
          height={720}
        >
          <source src="/media/tour.mp4" type="video/mp4" />
          Your browser cannot play this video. <a href="/media/tour.mp4">Download it</a>.
        </video>
        <details className="tour-text">
          <summary>Read the tour as text</summary>
          <ol>
            <li>
              <b>Customer view.</b> Anaya can’t take calls, so she writes “cant pick calls till 3,
              after 6 is better for the delivery, tower B east gate, reception can take it”.
            </li>
            <li>
              <b>Driver view, before.</b> Ravi sees only times and addresses. He would knock on
              Ishaan’s door in his booked slot, yet Ishaan has written that he is out.
            </li>
            <li>
              <b>Dispatcher view.</b> Needs you shows six replies read by the AI. Under Would fail:
              “Booked 14:00–15:00, but Ishaan is available only after 16:00”. Why? shows his words,
              what the AI read and the check against the route; his attempt to instruct the system
              changed nothing.
            </li>
            <li>
              <b>The fix.</b> Offer times proposes 16:00–17:00 and 17:00–18:00. Ishaan picks one on
              his phone and the office accepts it. Kabir’s three instructions go on the note in one
              click.
            </li>
            <li>
              <b>Driver view, after.</b> Ishaan’s stop is at 16:00–17:00, and stops carry short,
              approved lines instead of chat threads.
            </li>
          </ol>
          <p className="fine-print">Times depend on when a demo day starts.</p>
        </details>
      </section>
      <details className="more-ways">
        <summary>More ways to try: add and schedule deliveries with your own emails</summary>
        <div className="more-ways-body">
          <EmailAccess />
          <TestGuide />
        </div>
      </details>
    </div>
  );
}
