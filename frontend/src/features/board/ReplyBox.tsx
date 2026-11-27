import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api, errorText } from '../../lib/api';

type Draft = { reply: string; needs_staff: boolean; reason: string | null };

/**
 * Answer one customer message. "Draft with AI" fills the box from this delivery's record;
 * staff read, edit and send. Without a model, staff write the reply themselves.
 */
export default function ReplyBox({
  base,
  token,
  messageId,
  aiOn,
  onSent,
  onClose,
}: {
  base: string;
  token: string;
  messageId: string;
  aiOn: boolean;
  onSent: () => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  // A holding answer leaves the message open, so the delivery stays under To approve.
  const [followUp, setFollowUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function makeDraft() {
    setBusy(true);
    setError('');
    try {
      const next = await api<Draft>(`${base}/messages/${messageId}/draft-reply`, token, {});
      setDraft(next);
      setText(next.reply);
      setFollowUp(next.needs_staff);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    setBusy(true);
    setError('');
    const origin = !draft ? 'staff' : text.trim() === draft.reply.trim() ? 'ai_draft' : 'ai_edited';
    try {
      await api(`${base}/replies`, token, {
        text,
        message_id: messageId,
        origin,
        follow_up: followUp,
      });
      await onSent();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="reply-box">
      {aiOn && (
        <button className="btn btn-small" disabled={busy} onClick={() => void makeDraft()}>
          <Sparkles size={14} />
          {busy && !draft ? 'Drafting…' : draft ? 'Draft again' : 'Draft with AI'}
        </button>
      )}
      {draft?.needs_staff && (
        <p className="needs-staff">
          Needs someone to act{draft.reason ? `: ${draft.reason}` : ''}. The draft doesn’t promise
          it.
        </p>
      )}
      <textarea
        rows={3}
        maxLength={600}
        value={text}
        aria-label="Reply to the customer"
        placeholder={aiOn ? 'Draft with AI, or write the reply yourself' : 'Write the reply'}
        onChange={(e) => setText(e.target.value)}
      />
      {draft && (
        <p className="fine-print">AI draft from this delivery’s record. Check it before sending.</p>
      )}
      <label className="check-label">
        <input type="checkbox" checked={followUp} onChange={(e) => setFollowUp(e.target.checked)} />
        We still need to act on this (keep it under To approve)
      </label>
      <div className="actions">
        <button
          className="btn btn-primary btn-small"
          disabled={busy || !text.trim()}
          onClick={() => void send()}
        >
          Send to customer
        </button>
        <button className="btn btn-ghost btn-small" disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
      {error && (
        <div className="notice notice-error" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
