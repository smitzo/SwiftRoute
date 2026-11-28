import { useCallback, useEffect, useState } from 'react';
import Brand from '../components/Brand';
import Empty from '../components/Empty';
import TestGuide from '../features/account/TestGuide';
import { api, ApiError, clock, customerLink, driverLink, errorText, windowLabel } from '../lib/api';
import {
  dayLabel,
  forgetAccount,
  officeLink,
  officeUrl,
  readAccount,
  signOut,
} from '../lib/account';
import type { AccountOverview } from '../types/delivery';

/** Everything one email is part of: its office days, its routes and its deliveries. */
export default function Account() {
  const session = readAccount();
  const token = session?.token;
  const [data, setData] = useState<AccountOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [day, setDay] = useState('');
  const load = useCallback(async () => {
    if (!token) return;
    try {
      setData(await api<AccountOverview>('/api/account', token));
      setError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        forgetAccount();
        window.location.assign('/');
        return;
      }
      setError(errorText(e));
    }
  }, [token]);
  useEffect(() => {
    void load();
    // Assignments made by a dispatcher elsewhere appear without a reload.
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void load();
    }, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  async function openOffice(date?: string) {
    setBusy(date ?? 'today');
    setError('');
    try {
      const office = await officeLink(date);
      window.location.assign(officeUrl(office.token));
    } catch (e) {
      setError(errorText(e));
      setBusy('');
    }
  }
  async function leave() {
    await signOut();
    window.location.assign('/');
  }

  if (!session) return null;
  const today = data?.today ?? new Date().toLocaleDateString('en-CA');
  return (
    <div className="landing account">
      <header className="landing-bar">
        <Brand />
        <span className="account-who">
          <span>
            <strong>{data?.name ?? session.name}</strong> · {session.email}
          </span>
          <button className="btn btn-ghost btn-small" onClick={() => void leave()}>
            Sign out
          </button>
        </span>
      </header>
      <main className="account-main">
        <div className="account-intro">
          <h1>Your office, route and deliveries</h1>
          <p className="muted">
            Everything linked to <b>{session.email}</b>. A dispatcher who enters this email as the
            driver or the customer puts the delivery here.
          </p>
        </div>
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        <div className="account-grid">
          <section className="panel" aria-labelledby="office-heading">
            <div className="panel-heading">
              <h2 id="office-heading">Your office</h2>
              <span className="counter">as dispatcher</span>
            </div>
            <div className="section-body">
              <button
                className="btn btn-primary"
                disabled={Boolean(busy)}
                onClick={() => void openOffice()}
              >
                {busy === 'today' ? 'Opening…' : 'Today’s office'}
              </button>
              <form
                className="day-picker"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (day) void openOffice(day);
                }}
              >
                <label>
                  Plan another day
                  <input
                    type="date"
                    value={day}
                    min={today}
                    onChange={(e) => setDay(e.target.value)}
                  />
                </label>
                <button className="btn" disabled={!day || Boolean(busy)}>
                  {busy && busy === day ? 'Opening…' : 'Open day'}
                </button>
              </form>
              {data && data.offices.length > 0 && (
                <ul className="account-list">
                  {data.offices.map((o) => (
                    <li key={o.date}>
                      <span>
                        <strong>{dayLabel(o.date, today)}</strong>
                        <small className="num">{o.date}</small>
                      </span>
                      <span className="muted num">
                        {o.deliveries} {o.deliveries === 1 ? 'delivery' : 'deliveries'}
                      </span>
                      <button
                        className="text-button"
                        disabled={Boolean(busy)}
                        onClick={() => void openOffice(o.date)}
                      >
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="panel" aria-labelledby="route-heading">
            <div className="panel-heading">
              <h2 id="route-heading">Your route</h2>
              <span className="counter">as driver</span>
            </div>
            {data && data.routes.length === 0 ? (
              <Empty title="No stops assigned to you yet">
                They appear here when a dispatcher enters {session.email} as the driver.
              </Empty>
            ) : (
              <ul className="account-list section-body">
                {data?.routes.map((r) => (
                  <li key={r.token}>
                    <span>
                      <strong>{dayLabel(r.date, today)}</strong>
                      <small>
                        {r.city} · shift{' '}
                        <span className="num">
                          {clock(r.shift_start)}–{clock(r.shift_end)}
                        </span>
                        {r.office ? ` · ${r.office}’s office` : ''}
                      </small>
                    </span>
                    <span className="muted num">
                      {r.delivered}/{r.stops} delivered
                    </span>
                    <a href={driverLink(r.token)}>Open route</a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel" aria-labelledby="deliveries-heading">
            <div className="panel-heading">
              <h2 id="deliveries-heading">Your deliveries</h2>
              <span className="counter">as customer</span>
            </div>
            {data && data.deliveries.length === 0 ? (
              <Empty title="No deliveries for you yet">
                They appear here when a dispatcher enters {session.email} as the customer.
              </Empty>
            ) : (
              <ul className="account-list section-body">
                {data?.deliveries.map((d) => (
                  <li key={d.token}>
                    <span>
                      <strong>
                        <span className="num">{d.reference}</span> · {dayLabel(d.date, today)}{' '}
                        <span className="num">{windowLabel(d.accepted_start, d.accepted_end)}</span>
                      </strong>
                      <small>
                        {d.address}, {d.neighborhood} · driver {d.driver}
                      </small>
                    </span>
                    <span
                      className={`chip ${
                        d.status === 'delivered' ? 'chip-ok' : d.late ? 'chip-bad' : 'chip-plain'
                      }`}
                    >
                      {d.status === 'delivered' ? 'Delivered' : d.late ? 'Late' : 'On the way'}
                    </span>
                    <a href={customerLink(d.token)}>Open</a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        {!data && !error && (
          <p className="loading" role="status">
            Loading your account…
          </p>
        )}
        <TestGuide
          open={Boolean(
            data && !data.offices.length && !data.routes.length && !data.deliveries.length,
          )}
        />
      </main>
      <footer className="landing-foot">
        <a href="/?demo">Open a ready-made demo day</a> instead. SwiftRoute is a fictional courier.
        No real deliveries, calls or messages are made.
      </footer>
    </div>
  );
}
