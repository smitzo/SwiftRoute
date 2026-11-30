import Account from './pages/Account';
import Landing from './pages/Landing';
import { readAccount } from './lib/account';
import Operations from './pages/Operations';
import Customer from './pages/Customer';
import Driver from './pages/Driver';

export default function App() {
  const token = window.location.hash.slice(1);
  if (window.location.pathname === '/operations' && token) return <Operations token={token} />;
  if (window.location.pathname === '/customer' && token) return <Customer token={token} />;
  if (window.location.pathname === '/driver' && token) return <Driver token={token} />;
  // Signed-in people land on their account; /?demo still opens the interactive demo.
  const demo = new URLSearchParams(window.location.search).has('demo');
  return readAccount() && !demo ? <Account /> : <Landing />;
}
