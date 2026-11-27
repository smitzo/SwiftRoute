import { WifiOff } from 'lucide-react';

export default function ConnectionStatus({
  ready,
  online,
  savedAt,
  onRefresh,
}: {
  ready: boolean;
  online: boolean;
  savedAt: number | null;
  onRefresh: () => void;
}) {
  if (ready)
    return (
      <p className="last-loaded">
        Last loaded {savedAt ? new Date(savedAt).toLocaleTimeString() : 'just now'} · changes
        refresh periodically
      </p>
    );
  return (
    <div className="notice notice-warning connection-status" role="status">
      <WifiOff size={18} />
      <div>
        <strong>
          {online ? 'Refresh before making changes' : 'Offline · saved records are read only'}
        </strong>
        <p>
          {savedAt
            ? `Last loaded ${new Date(savedAt).toLocaleString()}. Confirmed details may be out of date.`
            : 'An internet connection is needed to load the shared record.'}{' '}
          Text drafts stay on this device. Reconnect, refresh, then submit explicitly.
        </p>
        <button className="text-button" onClick={onRefresh} disabled={!online}>
          Refresh shared record
        </button>
      </div>
    </div>
  );
}
