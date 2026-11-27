import { WifiOff } from 'lucide-react';

const time = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export default function ConnectionStatus({
  ready,
  online,
  savedAt,
  onRefresh,
  quiet = false,
  offlineText,
}: {
  offlineText?: string;
  quiet?: boolean;
  ready: boolean;
  online: boolean;
  savedAt: number | null;
  onRefresh: () => void;
}) {
  if (ready && quiet) return null;
  if (ready)
    return (
      <span className="last-loaded">
        Updated <time className="num">{savedAt ? time(savedAt) : 'just now'}</time>
      </span>
    );
  return (
    <div className="notice notice-warning connection-status" role="status">
      <WifiOff size={16} />
      <div>
        <strong>{online ? 'Refresh before making changes' : 'Offline'}</strong>
        <p>
          {savedAt
            ? `Showing what was loaded at ${time(savedAt)}. It may be out of date.`
            : 'A connection is needed to load this record.'}{' '}
          {offlineText ?? 'Anything you type stays on this device until you send it.'}
        </p>
        <button className="text-button" onClick={onRefresh} disabled={!online}>
          Refresh now
        </button>
      </div>
    </div>
  );
}
