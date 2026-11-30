import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { BrandMark } from '../components/Brand';
import ConnectionStatus from '../components/ConnectionStatus';
import Empty from '../components/Empty';
import RoleBar from '../components/RoleBar';
import Board from '../features/board/Board';
import DeliveryForm from '../features/board/DeliveryForm';
import DemoPhones from '../features/board/DemoPhones';
import ListView from '../features/board/ListView';
import NeedsYou from '../features/board/NeedsYou';
import NewDelivery from '../features/board/NewDelivery';
import { stageOf } from '../features/board/stages';
import { dayLabel, goToOffice, officeLink } from '../lib/account';
import { readSession } from '../lib/demoSession';
import { api, driverLink, errorText } from '../lib/api';
import type { Health, Stops } from '../types/delivery';
import { confirmedSnapshot, useCachedRecord } from '../hooks/useCachedRecord';

export default function Operations({ token }: { token: string }) {
  const { data, savedAt, online, readyToWrite, saveFresh, markStale } = useCachedRecord<Stops>(
    `swiftroute:stops:${token}`,
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  // The office opens on what needs the dispatcher; the board and list stay one click away.
  const [view, setView] = useState<'needs' | 'kanban' | 'list'>('needs');
  const [query, setQuery] = useState('');
  const [todoOnly, setTodoOnly] = useState(false);
  const [lateOnly, setLateOnly] = useState(false);
  const [city, setCity] = useState('');
  const [driverId, setDriverId] = useState('');
  const [phones, setPhones] = useState(false);
  const [adding, setAdding] = useState(false);
  // Only a failed load (or being offline) earns the stale-data warning, not a load in flight.
  const [failed, setFailed] = useState(false);
  // The demo bar above already offers the three views and New demo day.
  const demoBar = readSession()?.staff === token && window.self === window.top;
  const refresh = useCallback(async () => {
    setError('');
    try {
      const next = await api<Stops>('/api/operations/stops', token);
      saveFresh(next, {
        ...next,
        stops: next.stops.map(confirmedSnapshot),
        completed: next.completed.map(confirmedSnapshot),
      });
      setFailed(false);
    } catch (e) {
      markStale();
      setFailed(true);
      setError(errorText(e));
    }
  }, [token, saveFresh, markStale]);
  useEffect(() => {
    if (online) {
      void refresh();
      void api<Health>('/health')
        .then(setHealth)
        .catch(() => {});
    }
  }, [refresh, online]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [refresh]);
  // An office of a signed-in email: deliveries are added by hand, one office per day.
  const account = Boolean(data?.owner_email);
  const today = data
    ? new Date().toLocaleDateString('en-CA', { timeZone: data.timezone })
    : new Date().toLocaleDateString('en-CA');
  async function goToDay(by: number) {
    if (!data) return;
    const next = new Date(data.service_date + 'T12:00:00');
    next.setDate(next.getDate() + by);
    try {
      const office = await officeLink(next.toLocaleDateString('en-CA'));
      goToOffice(office.token);
    } catch (e) {
      setError(errorText(e));
    }
  }
  const all = [...(data?.stops || []), ...(data?.completed || [])];
  const current = all.find((d) => d.id === open);
  const q = query.trim().toLowerCase();
  const shown = all.filter(
    (d) =>
      (!q ||
        `${d.customer_name} ${d.reference} ${d.neighborhood} ${d.address}`
          .toLowerCase()
          .includes(q)) &&
      (!todoOnly || stageOf(d) === 'to_approve') &&
      (!lateOnly || Boolean(d.late)) &&
      (!city || d.driver.city === city) &&
      (!driverId || d.driver.id === driverId),
  );
  function step(by: number) {
    const list = shown.length ? shown : all;
    const at = list.findIndex((d) => d.id === open);
    setOpen(list[(at + by + list.length) % list.length].id);
  }
  return (
    <div className="office-app">
      <RoleBar role="dispatcher" token={token} />
      <header className="navbar">
        <a className="nav-brand" href="/" aria-label="SwiftRoute home">
          <BrandMark size={20} />
          SwiftRoute
        </a>
        <nav aria-label="Menu">
          <button className="nav-item on" onClick={() => setOpen(null)}>
            Deliveries
          </button>
        </nav>
        <div className="nav-end">
          {data?.staff_name && <span className="nav-user">{data.staff_name} · Dispatcher</span>}
          {data?.demo_clock && (
            <span
              className="ai-status"
              title="Opened outside working hours, so this example runs on a demo clock"
            >
              Demo clock <span className="num">{data.demo_clock}</span>
            </span>
          )}
          {/* Shown once known, so it never flashes "off" while the status loads. */}
          {health && (
            <span
              className="ai-status"
              title={
                health.ai_configured
                  ? 'Replies are read automatically. Staff approve every line.'
                  : 'Automatic reading is off. Write the driver note yourself.'
              }
            >
              <span className={`dot ${health.ai_configured ? 'dot-on' : ''}`} aria-hidden="true" />
              {health.ai_configured ? 'Auto-reading on' : 'Auto-reading off'}
            </span>
          )}
          {!readyToWrite && online && !failed ? (
            <span className="last-loaded" role="status">
              Loading…
            </span>
          ) : (
            <ConnectionStatus
              ready={readyToWrite}
              online={online}
              savedAt={savedAt}
              onRefresh={() => void refresh()}
            />
          )}
          {account ? (
            <button
              className="btn btn-primary btn-small"
              disabled={!readyToWrite}
              onClick={() => {
                setOpen(null);
                setAdding(true);
              }}
            >
              <Plus size={14} />
              New delivery
            </button>
          ) : null}
          {/* The demo bar already has Driver view; email offices keep this link. */}
          {account && data?.driver_token && (
            <a
              className="btn btn-small"
              href={driverLink(data.driver_token)}
              target="_blank"
              rel="noreferrer"
            >
              Driver page
              <ArrowUpRight size={14} />
            </a>
          )}
          {!demoBar && (
            <>
              <button
                className="btn btn-small btn-toggle"
                aria-pressed={phones}
                onClick={() => setPhones(!phones)}
              >
                Phones
              </button>
              <a className="btn btn-ghost btn-small" href={account ? '/' : '/?demo'}>
                {account ? 'Your account' : 'New demo day'}
              </a>
            </>
          )}
        </div>
      </header>

      <div className="control-panel">
        <div className="crumbs">
          {current ? (
            <>
              <button className="crumb-link" onClick={() => setOpen(null)}>
                Deliveries
              </button>
              <span aria-hidden="true">/</span>
              <strong>
                {current.reference} {current.customer_name}
              </strong>
              <span className="pager num">
                {Math.max(1, shown.findIndex((d) => d.id === current.id) + 1)} / {shown.length}
                <button
                  aria-label="Previous delivery"
                  onClick={() => step(-1)}
                  disabled={shown.length < 2}
                >
                  ‹
                </button>
                <button
                  aria-label="Next delivery"
                  onClick={() => step(1)}
                  disabled={shown.length < 2}
                >
                  ›
                </button>
              </span>
            </>
          ) : (
            <strong>Deliveries</strong>
          )}
        </div>
        {data && !current && !adding && (
          <div className="cp-row">
            {view !== 'needs' && (
              <>
                <div className="search" role="search">
                  {account ? (
                    <span className="facet day-switch">
                      <button aria-label="Previous day" onClick={() => void goToDay(-1)}>
                        ‹
                      </button>
                      {dayLabel(data.service_date, today)}
                      <button aria-label="Next day" onClick={() => void goToDay(1)}>
                        ›
                      </button>
                    </span>
                  ) : (
                    <span className="facet">Today</span>
                  )}
                  {todoOnly && (
                    <span className="facet">
                      To approve
                      <button
                        aria-label="Remove the To approve filter"
                        onClick={() => setTodoOnly(false)}
                      >
                        ×
                      </button>
                    </span>
                  )}
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search customer, reference or area"
                    aria-label="Search deliveries"
                  />
                </div>
                <select
                  className="filter-select"
                  value={city}
                  aria-label="City"
                  onChange={(e) => {
                    setCity(e.target.value);
                    setDriverId('');
                  }}
                >
                  <option value="">All cities</option>
                  {[...new Set((data.drivers ?? []).map((d) => d.city))].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  className="filter-select"
                  value={driverId}
                  aria-label="Driver"
                  onChange={(e) => setDriverId(e.target.value)}
                >
                  <option value="">All drivers</option>
                  {(data.drivers ?? [])
                    .filter((d) => !city || d.city === city)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} · {d.city}
                      </option>
                    ))}
                </select>
                <button
                  className="btn btn-small btn-toggle"
                  aria-pressed={todoOnly}
                  onClick={() => setTodoOnly(!todoOnly)}
                >
                  To approve
                </button>
                <button
                  className="btn btn-small btn-toggle"
                  aria-pressed={lateOnly}
                  onClick={() => setLateOnly(!lateOnly)}
                >
                  Late{all.some((d) => d.late) ? ` · ${all.filter((d) => d.late).length}` : ''}
                </button>
                <span className="cp-meta num">
                  {shown.length} / {all.length}
                </span>
              </>
            )}
            {view === 'needs' && account && (
              <span className="facet day-switch">
                <button aria-label="Previous day" onClick={() => void goToDay(-1)}>
                  ‹
                </button>
                {dayLabel(data.service_date, today)}
                <button aria-label="Next day" onClick={() => void goToDay(1)}>
                  ›
                </button>
              </span>
            )}
            <div className="switcher view-tabs" role="group" aria-label="View">
              <button
                className="switcher-text"
                aria-pressed={view === 'needs'}
                onClick={() => setView('needs')}
              >
                Needs you
              </button>
              <button
                aria-pressed={view === 'kanban'}
                aria-label="Board"
                title="Board"
                onClick={() => setView('kanban')}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <rect x="1.5" y="2.5" width="3.5" height="11" fill="none" stroke="currentColor" />
                  <rect x="6.25" y="2.5" width="3.5" height="7" fill="none" stroke="currentColor" />
                  <rect x="11" y="2.5" width="3.5" height="9" fill="none" stroke="currentColor" />
                </svg>
              </button>
              <button
                aria-pressed={view === 'list'}
                aria-label="List"
                title="List"
                onClick={() => setView('list')}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M1.5 3.5h13M1.5 8h13M1.5 12.5h13" stroke="currentColor" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      <div className={`workspace ${phones ? 'with-phones' : ''}`}>
        <main className="view">
          {data && !current && !adding && account && view !== 'needs' && (
            <ol className="guide" aria-label="Try it">
              <li>
                <b>1</b> Press New delivery and name the customer and driver by email
              </li>
              <li>
                <b>2</b> The customer replies from their account or the Phones column
              </li>
              <li>
                <b>3</b> Tick what the driver needs; it appears on their route
              </li>
            </ol>
          )}
          {error && (
            <div className="notice notice-error" role="alert">
              {error}
            </div>
          )}
          {!data && !error && (
            <p className="loading" role="status">
              Opening today’s deliveries…
            </p>
          )}
          {data && adding && (
            <NewDelivery
              token={token}
              day={data.service_date}
              today={today}
              drivers={data.drivers ?? []}
              onCancel={() => setAdding(false)}
              onAdded={async (id) => {
                await refresh();
                setAdding(false);
                setOpen(id);
              }}
            />
          )}
          {data &&
            !adding &&
            (current ? (
              readyToWrite ? (
                <DeliveryForm
                  key={current.id}
                  token={token}
                  deliveryId={current.id}
                  stage={stageOf(current)}
                  onChanged={refresh}
                  aiOn={Boolean(health?.ai_configured)}
                />
              ) : online ? (
                <p className="loading" role="status">
                  Loading the latest version of this delivery…
                </p>
              ) : (
                <p className="notice notice-warning">
                  Reconnect and refresh to work on this delivery.
                </p>
              )
            ) : view === 'needs' ? (
              <NeedsYou
                token={token}
                canWrite={readyToWrite}
                aiOn={Boolean(health?.ai_configured)}
                demo={!account}
                empty={all.length === 0}
                onOpen={setOpen}
                onChanged={refresh}
              />
            ) : (
              <>
                {all.length === 0 ? (
                  <div className="panel">
                    <Empty
                      title={`No deliveries ${dayLabel(data.service_date, today).toLowerCase()} yet`}
                    >
                      Press New delivery to add one. The driver and the customer see it as soon as
                      they sign in with the emails you enter.
                    </Empty>
                  </div>
                ) : (
                  shown.length === 0 && (
                    <p className="muted">No deliveries match. Clear the search or the filter.</p>
                  )
                )}
                {view === 'kanban' ? (
                  <Board deliveries={shown} onOpen={setOpen} />
                ) : (
                  <ListView deliveries={shown} onOpen={setOpen} />
                )}
              </>
            ))}
        </main>
        {phones && data && all.length > 0 && !adding && (
          <DemoPhones
            token={token}
            deliveryId={current?.id ?? (all.find((d) => d.reference === 'SR-142') ?? all[0]).id}
            driverToken={
              (current && data.drivers?.find((d) => d.id === current.driver.id)?.token) ||
              data.driver_token
            }
          />
        )}
      </div>
    </div>
  );
}
