import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, ClipboardList, RefreshCw, Truck } from 'lucide-react';
import Brand from './components/Brand';
import Empty from './components/Empty';
import CasePanel from './CasePanel';
import DriverBoard from './DriverBoard';
import { api, errorText, windowLabel } from './api';
import type { Health, Stops } from './types';

export default function Operations({ token }: { token: string }) {
  const [data, setData] = useState<Stops | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'review' | 'driver'>('review');
  const refresh = useCallback(async () => {
    setBusy(true); setError('');
    try { const next = await api<Stops>('/api/operations/stops', token); setData(next); setSelected(old => old || next.stops[0]?.id || next.completed[0]?.id || ''); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void refresh(); void api<Health>('/health').then(setHealth).catch(() => {}); }, [refresh]);
  useEffect(() => { const timer = setInterval(() => { if (navigator.onLine && !document.hidden) void refresh(); }, 10000); return () => clearInterval(timer); }, [refresh]);
  const all = [...(data?.stops || []), ...(data?.completed || [])];
  const delivery = all.find(d => d.id === selected);
  return <div className="app-layout">
    <aside className="sidebar"><Brand light /><div className="sidebar-section"><span className="eyebrow">WORKSPACE</span><div className="nav-item active"><ClipboardList size={19} />Delivery desk</div></div>
      {data && <div className="shift"><Truck size={19} /><div><strong>{data.driver.name}</strong><span>{data.driver.city} · {windowLabel(data.driver.shift_start, data.driver.shift_end)}</span></div></div>}
      <div className="sidebar-bottom"><span className="badge badge-dark">Synthetic data only</span><p>Fresh examples use fictional customers and locations.</p><a href="/">Start a new example</a></div>
    </aside>
    <main className="workspace"><header className="workspace-top"><span className="breadcrumb">Operations / Delivery desk</span><span className="badge">{health?.ai_configured ? 'OpenAI configured' : 'Manual review available'}</span></header>
      <div className="page-title"><div><span className="eyebrow">A CLEARER DAY ON THE ROAD</span><h1>Delivery desk</h1><p>Customer replies and confirmed instructions, in one place.</p></div><button className="btn btn-outline" onClick={() => void refresh()} disabled={busy}><RefreshCw size={16} />{busy ? 'Refreshing…' : 'Refresh'}</button></div>
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {data && <div className="overview"><div><CalendarDays size={18} /><span>{new Date(data.service_date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div><div><strong>{data.stops.length}</strong><span>stops remaining</span></div><div><strong>{data.stops.filter(d => d.pending).length}</strong><span>need review</span></div><div><strong>{data.completed.length}</strong><span>completed</span></div></div>}
      {!data && !error && <div className="loading" role="status">Opening the shared delivery records…</div>}
      {data && <><div className="view-tabs" role="tablist" aria-label="Delivery workspace"><button role="tab" id="review-tab" aria-controls="review-panel" aria-selected={view === 'review'} onClick={() => setView('review')}><ClipboardList size={16} />Case review</button><button role="tab" id="driver-tab" aria-controls="driver-panel" aria-selected={view === 'driver'} onClick={() => setView('driver')}><Truck size={16} />Driver stop list</button></div>
      {view === 'driver' ? <div id="driver-panel" role="tabpanel" aria-labelledby="driver-tab"><DriverBoard data={data} token={token} onChanged={refresh} onReview={id => { setSelected(id); setView('review'); }} /></div> : <div id="review-panel" role="tabpanel" aria-labelledby="review-tab"><label className="mobile-picker">Delivery<select value={selected} onChange={e => setSelected(e.target.value)}>{all.map(d => <option key={d.id} value={d.id}>{d.reference} · {d.customer_name}</option>)}</select></label>
      <div className="desk-grid"><section className="stop-panel"><div className="panel-heading"><h2>Today’s stops</h2><span className="counter">{all.length}</span></div><div className="stop-list">{all.map((d, i) => <button className={`stop-row ${selected === d.id ? 'selected' : ''}`} key={d.id} onClick={() => setSelected(d.id)} aria-current={selected === d.id ? 'true' : undefined}><span className="stop-number">{String(i + 1).padStart(2, '0')}</span><span className="stop-info"><span className="stop-row-top"><strong>{d.reference}</strong><span className="stop-time">{windowLabel(d.accepted_start, d.accepted_end)}</span></span><span>{d.customer_name}</span><small>{d.neighborhood}</small>{d.pending && <span className="badge badge-pending">Needs review</span>}</span></button>)}</div></section>
      <section className="case-area">{delivery ? <CasePanel key={selected} token={token} deliveryId={selected} onChanged={refresh} /> : <Empty title="Choose a delivery" />}</section></div></div>}</>}
    </main>
  </div>;
}
