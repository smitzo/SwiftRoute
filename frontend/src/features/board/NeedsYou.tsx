import { useCallback, useEffect, useState } from 'react';
import Empty from '../../components/Empty';
import { api, errorText, windowLabel } from '../../lib/api';
import type {
  Attention,
  AttentionAction,
  AttentionCategory,
  AttentionItem,
} from '../../types/delivery';
import { problemOf } from './flags';

const GROUPS: { id: AttentionCategory; title: string; tone: string }[] = [
  { id: 'would_fail', title: 'Would fail', tone: 'bad' },
  { id: 'decide', title: 'Needs a decision', tone: 'warn' },
  { id: 'add_note', title: 'Fine as booked', tone: 'ok' },
  { id: 'waiting', title: 'Waiting for the customer', tone: 'plain' },
  { id: 'reading', title: 'Reading', tone: 'plain' },
  { id: 'nothing', title: 'Nothing to do', tone: 'plain' },
];
const KINDS: Record<string, string> = {
  delivery_window: 'Time',
  call_availability: 'Calls',
  entrance: 'Access',
  receiver: 'Who may receive',
  contact_preference: 'Contact',
  question: 'Question',
};
const DONE: Record<AttentionAction['kind'], string> = {
  offer_times: 'Times offered. The customer picks one on their page.',
  accept_window: 'Moved. The driver’s route shows the new slot.',
  keep_slot: 'Slot kept; any lines are on the driver’s note.',
  add_notes: 'Added to the driver’s note.',
  accept_request: 'Accepted. The driver’s route shows the new slot.',
  mark_read: 'Marked as read.',
  open: '',
};

/** The customer's words with each quoted part highlighted. */
function Quoted({ text, quotes }: { text: string; quotes: string[] }) {
  const ranges = quotes
    .map((q) => ({ q, at: q ? text.indexOf(q) : -1 }))
    .filter((r) => r.at >= 0)
    .sort((a, b) => a.at - b.at);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const { q, at: start } of ranges) {
    if (start < at) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<mark key={start}>{q}</mark>);
    at = start + q.length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <p className="bubble">{parts}</p>;
}

function Row({
  item,
  busy,
  canWrite,
  onRun,
  onOpen,
}: {
  item: AttentionItem;
  busy: boolean;
  canWrite: boolean;
  onRun: (item: AttentionItem, action: AttentionAction) => void;
  onOpen: (id: string) => void;
}) {
  const [why, setWhy] = useState(item.category === 'would_fail');
  const primary = item.action;
  return (
    <li className={`needs-row needs-${item.category}`}>
      <div className="needs-main">
        <div className="needs-ident">
          <span className="num">{item.reference}</span>
          <strong>{item.customer_name}</strong>
          <span className="muted">
            booked <span className="num">{windowLabel(item.slot.start, item.slot.end)}</span>
          </span>
        </div>
        <p className="needs-headline">{item.headline}</p>
        {item.note && <p className="needs-warning">{item.note}</p>}
        {item.message && (
          <button className="text-button" aria-expanded={why} onClick={() => setWhy(!why)}>
            {why ? 'Hide the reasoning' : 'Why?'}
          </button>
        )}
        {why && item.message && (
          <div className="needs-why">
            <div>
              <span className="label">Customer wrote</span>
              <Quoted text={item.message.text} quotes={item.suggestions.map((s) => s.quote)} />
            </div>
            <div>
              <span className="label">AI read</span>
              {item.suggestions.length ? (
                <ul>
                  {item.suggestions.map((s) => {
                    const problem = problemOf(s);
                    return (
                      <li key={s.id}>
                        <b>{KINDS[s.kind] ?? s.kind}</b> {s.label}
                        {problem && <em className="needs-problem"> · {problem.text}</em>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted">
                  {item.message.ai_state === 'processed'
                    ? 'No instructions in this reply.'
                    : 'Not read automatically. Open the delivery to review it.'}
                </p>
              )}
            </div>
            {item.check && (
              <div>
                <span className="label">Check against the route</span>
                <p>{item.check}</p>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="needs-actions">
        {primary && (
          <button
            className="btn btn-primary btn-small"
            disabled={busy || (!canWrite && primary.kind !== 'open')}
            onClick={() => onRun(item, primary)}
          >
            {primary.label}
          </button>
        )}
        {item.secondary && (
          <button
            className="btn btn-small"
            disabled={busy || !canWrite}
            onClick={() => onRun(item, item.secondary!)}
          >
            {item.secondary.label}
          </button>
        )}
        {primary?.kind !== 'open' && (
          <button className="btn btn-ghost btn-small" onClick={() => onOpen(item.delivery_id)}>
            Open
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * What needs the dispatcher, worst first: deliveries that would fail, decisions, lines to add.
 * Each row says why in one sentence and offers the one action that settles it.
 */
export default function NeedsYou({
  token,
  canWrite,
  aiOn,
  demo,
  empty,
  onOpen,
  onChanged,
}: {
  token: string;
  canWrite: boolean;
  aiOn: boolean;
  demo: boolean;
  empty: boolean;
  onOpen: (id: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [data, setData] = useState<Attention | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState('');
  const [fixed, setFixed] = useState(false);
  const load = useCallback(async () => {
    try {
      setData(await api<Attention>('/api/operations/attention', token));
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }, [token]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void load();
    }, 6000);
    return () => clearInterval(timer);
  }, [load]);

  async function run(item: AttentionItem, action: AttentionAction) {
    if (action.kind === 'open') return onOpen(item.delivery_id);
    const base = `/api/operations/deliveries/${item.delivery_id}`;
    setBusy(item.delivery_id);
    setError('');
    try {
      if (action.kind === 'offer_times') await api(base + '/clarification', token, {});
      if (action.kind === 'accept_window')
        await api(base + `/facts/${action.fact_id}`, token, { action: 'confirm' });
      if (action.kind === 'accept_request')
        await api(base + `/windows/${action.request_id}`, token, { action: 'accept' });
      if (action.kind === 'mark_read')
        await api(base + `/messages/${action.message_id}/handled`, token, {});
      // Keeping the slot leaves the customer's time out of the note; their other lines go in.
      for (const id of action.fact_ids ?? [])
        await api(base + `/facts/${id}`, token, {
          action: action.kind === 'keep_slot' ? 'reject' : 'confirm',
        });
      for (const id of action.note_ids ?? [])
        await api(base + `/facts/${id}`, token, { action: 'confirm' });
      setDone(`${item.reference} ${item.customer_name}: ${DONE[action.kind]}`);
      setFixed(true);
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      setError(`${item.reference}: ${errorText(e)}`);
    } finally {
      setBusy(null);
    }
  }

  const s = data?.summary;
  const items = data?.items ?? [];
  const reading = s?.reading ?? 0;
  return (
    <section className="needs" aria-label="Needs you">
      {demo && (
        <ol className="guide needs-guide" aria-label="Try it">
          <li className={data && !reading ? 'done' : ''}>
            <b>1</b> See what the AI caught in the customers’ replies
          </li>
          <li className={fixed ? 'done' : ''}>
            <b>2</b> Fix a delivery that would fail: Offer times or Move
          </li>
          <li>
            <b>3</b> Press <strong>Driver view</strong> at the top to see the route
          </li>
        </ol>
      )}
      {s && (
        <p className="needs-summary">
          <strong>
            {s.replies} {s.replies === 1 ? 'reply' : 'replies'}
          </strong>
          {aiOn && s.replies ? `, ${s.read_by_ai} read by AI` : ''}
          {reading ? ` (${reading} still reading)` : ''}
          {' · '}
          <span className="needs-count bad">{s.would_fail} would fail</span>
          {' · '}
          <span className="needs-count warn">{s.decide} need a decision</span>
          {' · '}
          <span className="needs-count ok">{s.add_note} fine as booked</span>
          {s.waiting ? ` · ${s.waiting} waiting for the customer` : ''}
          {s.nothing ? ` · ${s.nothing} nothing to do` : ''}
        </p>
      )}
      {done && (
        <p className="demo-note" role="status">
          {done}
        </p>
      )}
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
      {!data && !error && (
        <p className="loading" role="status">
          Checking the replies against the route…
        </p>
      )}
      {data && items.length === 0 && (
        <div className="panel">
          <Empty title={empty ? 'No deliveries yet' : 'Nothing needs you right now'}>
            {empty
              ? 'Press New delivery to add one. The driver and the customer see it when they sign in with the emails you enter.'
              : 'Replies that change a delivery, or add something the driver should know, appear here.'}
          </Empty>
        </div>
      )}
      {GROUPS.map((group) => {
        const rows = items.filter((i) => i.category === group.id);
        if (!rows.length) return null;
        return (
          <div className="needs-group" key={group.id}>
            <h2 className={`needs-head ${group.tone}`}>
              {group.title} <span className="counter">{rows.length}</span>
            </h2>
            <ul>
              {rows.map((item) => (
                <Row
                  key={item.delivery_id}
                  item={item}
                  busy={busy === item.delivery_id}
                  canWrite={canWrite}
                  onRun={(i, a) => void run(i, a)}
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
