import { roleLink, viewLabels, type DemoSession, type Role } from '../lib/demoSession';

// The story's order: the customer replies, the driver delivers, the dispatcher decides.
const VIEWS: Role[] = ['customer', 'driver', 'dispatcher'];

/** The three views of one demo day, side by side in one line; the open one is marked. */
export default function DemoViews({
  session,
  current,
  dark = false,
}: {
  session: DemoSession;
  current?: Role;
  dark?: boolean;
}) {
  return (
    <div className={`view-switch ${dark ? 'on-dark' : ''}`} role="group" aria-label="Demo views">
      {VIEWS.map((view) =>
        view === current ? (
          <span key={view} className="view-button" aria-current="page">
            {viewLabels[view]}
          </span>
        ) : (
          <a key={view} className="view-button" href={roleLink(session, view)}>
            {viewLabels[view]}
          </a>
        ),
      )}
    </div>
  );
}
