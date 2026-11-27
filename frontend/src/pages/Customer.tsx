import ConnectionStatus from '../components/ConnectionStatus';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, MapPin, RefreshCw, Send } from 'lucide-react';
import Brand from '../components/Brand';
import { CustomerWindows } from '../features/windows/WindowChoices';
import { api, errorText, sourceTime, windowLabel } from '../lib/api';
import { newDraft, readLocal, writeLocal } from '../lib/storage';
import type { Draft } from '../lib/storage';
import type { Delivery, Message } from '../types/delivery';
import { confirmedSnapshot, useCachedRecord } from '../hooks/useCachedRecord';

export default function Customer({ token }: { token: string }) {
  const draftKey = `swiftroute:reply:${token}`;
  const {
    data: delivery,
    savedAt,
    online,
    readyToWrite,
    saveFresh,
    markStale,
  } = useCachedRecord<Delivery>(`swiftroute:customer:${token}`);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState<Draft>(() => readLocal(draftKey, newDraft()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const [next, thread] = await Promise.all([
        api<Delivery>('/api/customer', token),
        api<Message[]>('/api/customer/messages', token),
      ]);
      saveFresh(next, confirmedSnapshot(next));
      setMessages(thread);
      setError('');
    } catch (e) {
      markStale();
      setError(errorText(e));
    }
  }, [token, saveFresh, markStale]);
  useEffect(() => {
    if (online) void refresh();
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [refresh, online]);
  function edit(text: string) {
    const next = newDraft(text);
    setDraft(next);
    writeLocal(draftKey, next);
    setSaved(false);
  }
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!readyToWrite) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/customer/messages', token, draft);
      const blank = newDraft();
      setDraft(blank);
      writeLocal(draftKey, blank);
      setSaved(true);
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="customer-page">
      <header className="customer-header">
        <Brand />
        <span className="badge">Fictional delivery</span>
      </header>
      <main className="customer-main">
        <ConnectionStatus
          ready={readyToWrite}
          online={online}
          savedAt={savedAt}
          onRefresh={() => void refresh()}
        />
        {error && (
          <div role="alert" className="notice notice-error">
            {error}{' '}
            <button className="text-button" onClick={() => void refresh()}>
              Refresh
            </button>
          </div>
        )}
        {!delivery && !error && <div className="loading">Opening your delivery…</div>}
        {delivery && (
          <>
            <div className="customer-intro">
              <span className="eyebrow">DELIVERY {delivery.reference}</span>
              <h1>Hello, {delivery.customer_name.split(' ')[0]}.</h1>
              <p>Can’t take a call? Leave your delivery instructions here.</p>
            </div>
            <section className="panel customer-delivery">
              <div className="delivery-status">
                <span
                  className={`badge ${delivery.status === 'delivered' ? 'badge-success' : 'badge-blue'}`}
                >
                  {delivery.status === 'delivered' ? 'Delivered' : 'Out for delivery'}
                </span>
                <button
                  className="icon-button"
                  title="Refresh delivery"
                  aria-label="Refresh delivery"
                  onClick={() => void refresh()}
                >
                  <RefreshCw size={16} />
                </button>
              </div>
              <div className="detail-line">
                <Clock3 size={19} />
                <div>
                  <small>Current delivery window · {delivery.timezone}</small>
                  <strong>{windowLabel(delivery.accepted_start, delivery.accepted_end)}</strong>
                  <span>
                    {new Date(delivery.service_date + 'T12:00:00').toLocaleDateString(undefined, {
                      day: 'numeric',
                      month: 'long',
                    })}{' '}
                    · a planned window, subject to staff confirmation of changes
                  </span>
                </div>
              </div>
              <div className="detail-line">
                <MapPin size={19} />
                <div>
                  <small>Delivery address</small>
                  <strong>{delivery.address}</strong>
                  <span>
                    {delivery.neighborhood}, {delivery.driver.city}
                  </span>
                </div>
              </div>
              {delivery.driver_note && (
                <div className="confirmed-note">
                  <span className="eyebrow">CONFIRMED INSTRUCTIONS</span>
                  <p>{delivery.driver_note}</p>
                </div>
              )}
            </section>
            {delivery.status !== 'delivered' && (
              <fieldset className="unboxed" disabled={!readyToWrite}>
                <CustomerWindows
                  delivery={delivery}
                  token={token}
                  onChanged={refresh}
                  onOther={() => {
                    document.getElementById('reply')?.focus();
                    document.getElementById('reply')?.scrollIntoView({
                      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                        ? 'instant'
                        : 'smooth',
                      block: 'center',
                    });
                  }}
                />
              </fieldset>
            )}
            {delivery.status !== 'delivered' && (
              <section className="panel reply-panel">
                <h2>Tell us what we should know</h2>
                <p className="muted">
                  When you’re available, which entrance to use, or who can receive it. Write
                  naturally.
                </p>
                <form onSubmit={submit}>
                  <label htmlFor="reply">Your message</label>
                  <textarea
                    id="reply"
                    rows={5}
                    maxLength={10000}
                    required
                    disabled={busy}
                    value={draft.text}
                    onChange={(e) => edit(e.target.value)}
                    placeholder="I’m in meetings until 3. After 6 works better. Use the east gate…"
                  />
                  <div className="field-meta">
                    <span>Draft saved on this device</span>
                    <span>{draft.text.length}/2000</span>
                  </div>
                  {saved && (
                    <div className="notice notice-success" role="status">
                      <CheckCircle2 size={18} /> Reply saved. Staff will review your request. Your
                      delivery window has not changed.
                    </div>
                  )}
                  <button
                    className="btn btn-primary"
                    type="submit"
                    disabled={busy || !draft.text.trim() || !readyToWrite}
                  >
                    <Send size={16} />
                    {busy ? 'Saving your reply…' : 'Send reply'}
                  </button>
                </form>
                <p className="fine-print">
                  A request becomes an instruction after staff confirm it. This page does not place
                  phone calls.
                </p>
              </section>
            )}
            {messages.length > 0 && (
              <section className="panel">
                <div className="panel-heading">
                  <h2>Your messages</h2>
                  <span className="counter">{messages.length}</span>
                </div>
                <div className="thread">
                  {messages.map((message) => (
                    <article className="message" key={message.id}>
                      <div className="message-meta">
                        <strong>{message.source === 'customer' ? 'You' : 'Added by staff'}</strong>
                        <time dateTime={message.received_at}>
                          {sourceTime(message.received_at)}
                        </time>
                      </div>
                      <p>{message.text}</p>
                      <small>Received · shared with the delivery team</small>
                    </article>
                  ))}
                </div>
              </section>
            )}
            <footer className="customer-footer">
              SwiftRoute · Synthetic example only. Please do not enter personal information.
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
