import ConnectionStatus from '../components/ConnectionStatus';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import Brand from '../components/Brand';
import Empty from '../components/Empty';
import CasePanel from '../features/review/CasePanel';
import DriverBoard from '../features/driver/DriverBoard';
import { api, errorText, windowLabel } from '../lib/api';
import type { Health, Stops } from '../types/delivery';
import { confirmedSnapshot, useCachedRecord } from '../hooks/useCachedRecord';

function TopBar({ data, health }: { data: Stops | null; health: Health | null }) {
  const neighborhoods = data
    ? [...new Set([...data.stops, ...data.completed].map((d) => d.neighborhood))].join('–')
    : '';
  return (
    <header className="top-bar">
      <Brand />
      {data && (
        <dl className="top-facts">
          <div>
            <dt>Service date</dt>
            <dd className="num">
              {new Date(data.service_date + 'T12:00:00').toLocaleDateString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
            </dd>
          </div>
          <div>
            <dt>Hub</dt>
            <dd>
              {data.driver.city}
              {neighborhoods && ` · ${neighborhoods}`}
            </dd>
          </div>
          <div>
            <dt>Driver</dt>
            <dd>{data.driver.name}</dd>
          </div>
          <div>
            <dt>Shift</dt>
            <dd className="num">{windowLabel(data.driver.shift_start, data.driver.shift_end)}</dd>
          </div>
        </dl>
      )}
      <p className="ai-status">
        <span className={`dot ${health?.ai_configured ? 'dot-on' : ''}`} aria-hidden="true" />
        {health?.ai_configured
          ? 'Replies are read automatically · staff confirm every fact'
          : 'Automatic reading is off · review replies manually'}
      </p>
    </header>
  );
}

export default function Operations({ token }: { token: string }) {
  const { data, savedAt, online, readyToWrite, saveFresh, markStale } = useCachedRecord<Stops>(
    `swiftroute:stops:${token}`,
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'review' | 'driver'>('review');
  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const next = await api<Stops>('/api/operations/stops', token);
      saveFresh(next, {
        ...next,
        stops: next.stops.map(confirmedSnapshot),
        completed: next.completed.map(confirmedSnapshot),
      });
      setSelected((old) => old || next.stops[0]?.id || next.completed[0]?.id || '');
    } catch (e) {
      markStale();
      setError(errorText(e));
    } finally {
      setBusy(false);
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
    }, 10000);
    return () => clearInterval(timer);
  }, [refresh]);
  const all = [...(data?.stops || []), ...(data?.completed || [])];
  const delivery = all.find((d) => d.id === selected);
  useEffect(() => {
    if (!selected && all.length) setSelected(all[0].id);
  }, [selected, all]);
  return (
    <div className="ops">
      <TopBar data={data} health={health} />
      <div className="ops-bar">
        <div className="view-tabs" role="tablist" aria-label="Operations views">
          <button
            role="tab"
            id="review-tab"
            aria-controls="review-panel"
            aria-selected={view === 'review'}
            onClick={() => setView('review')}
          >
            Case review
          </button>
          <button
            role="tab"
            id="driver-tab"
            aria-controls="driver-panel"
            aria-selected={view === 'driver'}
            onClick={() => setView('driver')}
          >
            Driver stop list
          </button>
        </div>
        <div className="ops-bar-end">
          <ConnectionStatus
            ready={readyToWrite}
            online={online}
            savedAt={savedAt}
            onRefresh={() => void refresh()}
          />
          <button
            className="btn btn-ghost btn-small"
            onClick={() => void refresh()}
            disabled={busy}
          >
            <RefreshCw size={14} />
            {busy ? 'Refreshing…' : 'Refresh'}
          </button>
          <a className="btn btn-ghost btn-small" href="/">
            New example
          </a>
        </div>
      </div>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      {!data && !error && (
        <div className="loading" role="status">
          Opening the shared delivery records…
        </div>
      )}
      {data &&
        (view === 'driver' ? (
          <div id="driver-panel" role="tabpanel" aria-labelledby="driver-tab">
            <DriverBoard
              data={data}
              token={token}
              onChanged={refresh}
              readOnly={!readyToWrite}
              onReview={(id) => {
                setSelected(id);
                setView('review');
              }}
            />
          </div>
        ) : (
          <div id="review-panel" role="tabpanel" aria-labelledby="review-tab" className="desk">
            <section className="panel stop-panel" aria-labelledby="stops-heading">
              <div className="panel-heading">
                <h2 id="stops-heading">Stops</h2>
                <span className="counter">
                  {data.stops.length} open · {data.completed.length} done
                </span>
              </div>
              <div className="stop-list">
                {all.map((d) => (
                  <button
                    className={`stop-row ${selected === d.id ? 'selected' : ''}`}
                    key={d.id}
                    onClick={() => setSelected(d.id)}
                    aria-current={selected === d.id ? 'true' : undefined}
                  >
                    <span className="num">{windowLabel(d.accepted_start, d.accepted_end)}</span>
                    <strong>{d.customer_name}</strong>
                    <small>
                      {d.reference}
                      {d.pending && <span className="chip chip-warn">Needs review</span>}
                    </small>
                  </button>
                ))}
              </div>
            </section>
            <div className="case-area">
              {delivery ? (
                readyToWrite ? (
                  <CasePanel
                    key={selected}
                    token={token}
                    deliveryId={selected}
                    onChanged={refresh}
                  />
                ) : (
                  <div className="panel section-body">
                    <span className="label">Saved confirmed record</span>
                    <h2>
                      {delivery.reference} · {delivery.customer_name}
                    </h2>
                    <p>{delivery.address}</p>
                    <strong className="num">
                      {windowLabel(delivery.accepted_start, delivery.accepted_end)}
                    </strong>
                    <p className="driver-note">
                      {delivery.driver_note || 'No additional instructions confirmed.'}
                    </p>
                    <p className="fine-print">
                      Refresh the shared record before reviewing proposals or making decisions.
                    </p>
                  </div>
                )
              ) : (
                <Empty title="Choose a delivery" />
              )}
            </div>
          </div>
        ))}
    </div>
  );
}
