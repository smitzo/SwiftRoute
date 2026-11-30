import { readAccount, signOut } from '../lib/account';
import { readSession, roleLabels, roleLink, type Role } from '../lib/demoSession';

const tokenFor = { dispatcher: 'staff', driver: 'driver', customer: 'customer' } as const;

/** In the demo, switch between the three people of the same example day. */
export default function RoleBar({ role, token }: { role: Role; token: string }) {
  const session = readSession();
  // Pages framed inside the office's phone column don't need their own switcher.
  if (window.self !== window.top) return null;
  if (!session || session[tokenFor[role]] !== token) return <AccountBar />;
  return (
    <nav className="role-bar" aria-label="Demo roles">
      <span>Demo{session.name ? ` · ${session.name} as ${roleLabels[session.role]}` : ''}</span>
      <span className="role-links">
        {(['dispatcher', 'driver', 'customer'] as Role[]).map((r) =>
          r === role ? (
            <strong key={r} aria-current="page">
              {roleLabels[r]}
            </strong>
          ) : (
            <a key={r} href={roleLink(session, r)}>
              {roleLabels[r]}
            </a>
          ),
        )}
        <a href="/?demo">Start over</a>
      </span>
    </nav>
  );
}

/** For someone signed in with an email: who they are and the way back to their account. */
function AccountBar() {
  const account = readAccount();
  if (!account) return null;
  return (
    <nav className="role-bar" aria-label="Account">
      <span>Signed in as {account.email}</span>
      <span className="role-links">
        <a href="/">Your account</a>
        <button
          className="role-bar-button"
          onClick={() => void signOut().then(() => window.location.assign('/'))}
        >
          Sign out
        </button>
      </span>
    </nav>
  );
}
