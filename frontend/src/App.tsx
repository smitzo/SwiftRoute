import Landing from './Landing';
import Operations from './Operations';

export default function App() {
  const token = decodeURIComponent(window.location.hash.slice(1));
  if (window.location.pathname === '/operations' && token) return <Operations token={token} />;
  if (window.location.pathname === '/customer' && token) return <main className="initial"><h1>Your delivery</h1><p>Opening your delivery record…</p></main>;
  return <Landing />;
}
