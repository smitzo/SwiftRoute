import { readAccount, signOut } from '../lib/account';
import { readSession, type Role } from '../lib/demoSession';
import DemoViews from './DemoViews';

const tokenFor = { dispatcher: 'staff', driver: 'driver', customer: 'customer' } as const;

/** In the interactive demo, switch between the three views of the same demo day. */
export default function RoleBar({ role, token }: { role: Role; token: string }) {
  const session = readSession();
  // Pages framed inside the office's phone column don't need their own switcher.
  if (window.self !== window.top) return null;
  if (!session || session[tokenFor[role]] !== token) return <AccountBar />;
  return (
    <nav className="role-bar demo-bar" aria-label="Interactive demo">
      <span className="demo-bar-label">Interactive demo</span>
      <DemoViews session={session} current={role} dark />
      <a className="demo-bar-new" href="/?demo">
        New demo day
      </a>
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
