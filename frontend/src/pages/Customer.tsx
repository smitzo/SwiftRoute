import ConnectionStatus from '../components/ConnectionStatus';
import RoleBar from '../components/RoleBar';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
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
  const [replies, setReplies] = useState<{ id: string; text: string; sent_at: string }[]>([]);
  const [draft, setDraft] = useState<Draft>(() => readLocal(draftKey, newDraft()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const [next, thread, answers] = await Promise.all([
        api<Delivery>('/api/customer', token),
        api<Message[]>('/api/customer/messages', token),
        api<{ id: string; text: string; sent_at: string }[]>('/api/customer/replies', token),
      ]);
      saveFresh(next, confirmedSnapshot(next));
      setMessages(thread);
      setReplies(answers);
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
  const isToday =
    delivery?.service_date ===
    new Date().toLocaleDateString('en-CA', { timeZone: delivery?.timezone || undefined });
  return (
    <div className="customer-page">
      <RoleBar role="customer" token={token} />
      <header className="customer-header">
        <Brand />
        <span className="chip chip-plain">Fictional delivery</span>
      </header>
      <main className="customer-main">
        <ConnectionStatus
          ready={readyToWrite}
          online={online}
          savedAt={savedAt}
          onRefresh={() => void refresh()}
          quiet
        />
        {error && (
          <div role="alert" className="notice notice-error">
            <div>
              {error}{' '}
              <button className="text-button" onClick={() => void refresh()}>
                Try again
              </button>
            </div>
          </div>
        )}
        {!delivery && !error && <div className="loading">Opening your delivery…</div>}
        {delivery && (
          <>
            <section className="slip" aria-label="Your delivery">
              <span className="label">
                SwiftRoute · <span className="num">{delivery.reference}</span>
              </span>
              {delivery.status === 'delivered' ? (
                <strong>Your parcel has been delivered.</strong>
              ) : (
                <strong>
                  Your parcel arrives {isToday ? 'today' : 'on ' + delivery.service_date},{' '}
                  <span className="num">
                    {windowLabel(delivery.accepted_start, delivery.accepted_end)}
                  </span>
                </strong>
              )}
              <span className="muted">
                {delivery.address} · {delivery.neighborhood}
              </span>
              {/* Live route progress only means something on the delivery day. */}
              {delivery.status !== 'delivered' && isToday && delivery.progress?.stop && (
                <div className="progress" aria-label="Where your parcel is">
                  <ol className="progress-track" aria-hidden="true">
                    {Array.from({ length: delivery.progress.total }, (_, i) => (
                      <li
                        key={i}
                        className={
                          i < delivery.progress!.delivered
                            ? 'done'
                            : i + 1 === delivery.progress!.stop
                              ? 'you'
                              : ''
                        }
                      />
                    ))}
                  </ol>
                  <p>
                    {delivery.progress.ahead === 0
                      ? 'You’re the driver’s next stop.'
                      : `${delivery.progress.ahead} stop${delivery.progress.ahead === 1 ? '' : 's'} before yours.`}{' '}
                    <span className="muted num">
                      Stop {delivery.progress.stop} of {delivery.progress.total} ·{' '}
                      {delivery.progress.delivered} delivered today
                    </span>
                  </p>
                  {delivery.late && (
                    <p className="late-note">
                      Running behind your window. Your parcel is still on today’s route.
                    </p>
                  )}
                </div>
              )}
              {delivery.driver_note && (
                <div className="slip-note">
                  <span className="label">The driver has these instructions</span>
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
              <form className="reply" onSubmit={submit}>
                <h1>Hi {delivery.customer_name.split(' ')[0]}, anything the driver should know?</h1>
                <label htmlFor="reply" className="muted">
                  When you’re free, which gate, who can take it. Write it like a text.
                </label>
                <textarea
                  id="reply"
                  rows={5}
                  maxLength={2000}
                  required
                  disabled={busy}
                  value={draft.text}
                  onChange={(e) => edit(e.target.value)}
                  placeholder="In meetings until 11. Use the side gate. My neighbour in 4B can take it."
                />
                {draft.text.length > 1500 && (
                  <div className="field-meta">
                    <span className="num">{draft.text.length} / 2000</span>
                  </div>
                )}
                {saved && (
                  <div className="notice notice-success" role="status">
                    <CheckCircle2 size={16} />
                    <div>Sent. The team will check it and update the driver.</div>
                  </div>
                )}
                <button
                  className="btn btn-primary btn-large"
                  type="submit"
                  disabled={busy || !draft.text.trim() || !readyToWrite}
                >
                  <Send size={16} />
                  {busy ? 'Sending…' : 'Send to the delivery team'}
                </button>
              </form>
            )}

            {(messages.length > 0 || replies.length > 0) && (
              <section className="sent" aria-labelledby="sent-heading">
                <h2 id="sent-heading" className="label">
                  Messages
                </h2>
                <ol>
                  {[
                    ...messages.map((m) => ({
                      id: m.id,
                      at: m.received_at,
                      who: m.source === 'customer' ? 'You' : 'Added by the team',
                      text: m.text,
                      team: false,
                    })),
                    ...replies.map((r) => ({
                      id: r.id,
                      at: r.sent_at,
                      who: 'SwiftRoute team',
                      text: r.text,
                      team: true,
                    })),
                  ]
                    .sort((a, b) => a.at.localeCompare(b.at))
                    .map((item) => (
                      <li key={item.id} className={item.team ? 'from-team' : ''}>
                        <div className="sent-meta">
                          <span>{item.who}</span>
                          <time dateTime={item.at}>{sourceTime(item.at)}</time>
                        </div>
                        <p>{item.text}</p>
                      </li>
                    ))}
                </ol>
              </section>
            )}
            <footer className="customer-footer">
              SwiftRoute demo with fictional deliveries. Please don’t enter personal details.
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
