import { useState } from 'react';
import { Check, PencilLine, Plus, X } from 'lucide-react';
import { api, clock, errorText } from '../../lib/api';
import type { Fact, FactKind, FactValue, Message } from '../../types/delivery';
import { blockingFlags, factLabels } from './Proposals';

const minutes = (value: string) =>
  value ? Number(value.split(':')[0]) * 60 + Number(value.split(':')[1]) : null;

function ValueFields({
  kind,
  value,
  onChange,
}: {
  kind: FactKind;
  value: FactValue;
  onChange: (value: FactValue) => void;
}) {
  const patch = (next: Partial<FactValue>) => onChange({ ...value, ...next });
  const mode = value.mode || 'unspecified';
  return (
    <>
      <label>
        Confirmed wording
        <input
          maxLength={400}
          required
          value={value.label}
          onChange={(e) => patch({ label: e.target.value })}
        />
      </label>
      {(kind === 'delivery_window' || kind === 'call_availability') && (
        <>
          {kind === 'call_availability' && (
            <label>
              Call availability direction
              <select
                required
                value={mode}
                onChange={(e) =>
                  patch({ mode: e.target.value, start_minute: null, end_minute: null })
                }
              >
                <option value="unspecified">Choose direction…</option>
                <option value="unavailable_before">No calls before a time</option>
                <option value="available_after">Calls after a time</option>
                <option value="unavailable_after">No calls after a time</option>
                <option value="available_before">Calls before a time</option>
                <option value="unavailable_between">No calls during a range</option>
                <option value="available_between">Calls during a range</option>
              </select>
            </label>
          )}
          <div className="form-grid">
            {!['unavailable_before', 'available_before'].includes(mode) && (
              <label>
                {kind === 'delivery_window' ? 'Delivery start' : 'Start time'}
                <input
                  type="time"
                  required
                  value={value.start_minute == null ? '' : clock(value.start_minute)}
                  onChange={(e) => patch({ start_minute: minutes(e.target.value) })}
                />
              </label>
            )}
            {!['available_after', 'unavailable_after'].includes(mode) && (
              <label>
                {mode === 'unavailable_before'
                  ? 'No calls before'
                  : mode === 'available_before'
                    ? 'Calls before'
                    : 'End time'}
                <input
                  type="time"
                  required
                  value={value.end_minute == null ? '' : clock(value.end_minute)}
                  onChange={(e) => patch({ end_minute: minutes(e.target.value) })}
                />
              </label>
            )}
          </div>
          <label>
            Delivery date · optional
            <input
              type="date"
              value={value.service_date || ''}
              onChange={(e) => patch({ service_date: e.target.value || null })}
            />
          </label>
        </>
      )}
      {kind === 'receiver' && (
        <>
          <label>
            Who may receive
            <input
              required
              maxLength={200}
              value={value.receiver || ''}
              onChange={(e) => patch({ receiver: e.target.value })}
            />
          </label>
          <label>
            Condition · preserve the customer’s qualification
            <input
              maxLength={300}
              value={value.condition || ''}
              onChange={(e) => patch({ condition: e.target.value || null })}
              placeholder="Only if the customer is absent"
            />
          </label>
        </>
      )}
    </>
  );
}

export function FactReview({
  fact,
  base,
  token,
  onChanged,
}: {
  fact: Fact;
  base: string;
  token: string;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<FactValue>(fact.value);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = fact.flags.some((flag) => blockingFlags.has(flag));
  const question = fact.kind === 'question';
  async function decide(action: 'confirm' | 'correct' | 'reject') {
    setBusy(true);
    setError('');
    try {
      await api(`${base}/facts/${fact.id}`, token, {
        action,
        ...(action === 'correct' ? { value } : {}),
        reason,
      });
      await onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="review-actions">
      <div className="fact-actions">
        {!question && (
          <>
            <button
              className="btn btn-primary btn-small"
              disabled={busy || blocked || editing}
              title={blocked ? 'Correct this fact or ask the customer first' : undefined}
              onClick={() => void decide('confirm')}
            >
              <Check size={14} />
              Confirm
            </button>
            <button
              className="btn btn-small"
              disabled={busy || editing}
              onClick={() => {
                setValue(fact.value);
                setEditing(true);
              }}
            >
              <PencilLine size={14} />
              Correct
            </button>
          </>
        )}
        <button
          className="btn btn-ghost btn-small"
          disabled={busy || editing}
          onClick={() => void decide('reject')}
        >
          <X size={14} />
          {question ? 'Dismiss' : 'Reject'}
        </button>
      </div>
      {error && (
        <div className="notice notice-error fact-wide" role="alert">
          {error}
        </div>
      )}
      {editing && (
        <form
          className="fact-editor fact-wide"
          onSubmit={(e) => {
            e.preventDefault();
            void decide('correct');
          }}
        >
          <p className="fine-print">
            Correct only from what the customer wrote. To change the delivery time, offer windows
            instead.
          </p>
          <ValueFields kind={fact.kind} value={value} onChange={setValue} />
          <label>
            Reason for the correction
            <input
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="actions">
            <button className="btn btn-primary btn-small" disabled={busy} type="submit">
              {busy ? 'Saving…' : 'Confirm correction'}
            </button>
            <button
              className="btn btn-ghost btn-small"
              type="button"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function ManualFact({
  messages,
  base,
  token,
  onChanged,
}: {
  messages: Message[];
  base: string;
  token: string;
  onChanged: () => Promise<void>;
}) {
  const [messageId, setMessageId] = useState(messages[messages.length - 1]?.id || '');
  const [kind, setKind] = useState<FactKind>('entrance');
  const [value, setValue] = useState<FactValue>({ label: '' });
  const [quote, setQuote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = messages.find((m) => m.id === messageId) || messages[messages.length - 1];
  async function submit(e: React.SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`${base}/manual-facts`, token, { message_id: selected.id, kind, value, quote });
      setValue({ label: '' });
      setQuote('');
      await onChanged();
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  if (!messages.length) return null;
  return (
    <details className="manual-form">
      <summary>
        <Plus size={16} />
        Add a fact yourself
      </summary>
      <form onSubmit={submit} className="manual-body">
        <p className="fine-print">
          Use this when interpretation is unavailable or misses a detail. Manual facts still need a
          source quote and a separate confirmation.
        </p>
        {error && (
          <div role="alert" className="notice notice-error">
            {error}
          </div>
        )}
        <label>
          Source reply
          <select
            value={selected.id}
            onChange={(e) => {
              setMessageId(e.target.value);
              setQuote('');
            }}
          >
            {messages.map((m, i) => (
              <option key={m.id} value={m.id}>
                Reply {i + 1} · {m.text.slice(0, 65)}
              </option>
            ))}
          </select>
        </label>
        <blockquote className="source-preview">{selected.text}</blockquote>
        <label>
          Fact type
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as FactKind);
              setValue({ label: '' });
            }}
          >
            {Object.entries(factLabels)
              .filter(([key]) => key !== 'question')
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <ValueFields kind={kind} value={value} onChange={setValue} />
        <label>
          Exact supporting words
          <textarea
            required
            rows={2}
            maxLength={2000}
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
          />
        </label>
        <div className="actions">
          <button
            className="btn btn-primary btn-small"
            disabled={busy || !quote || !selected.text.includes(quote)}
            type="submit"
          >
            {busy ? 'Adding…' : 'Add for review'}
          </button>
          <button
            className="btn btn-ghost btn-small"
            type="button"
            onClick={() => setQuote(selected.text)}
          >
            Use full reply as quote
          </button>
        </div>
      </form>
    </details>
  );
}
