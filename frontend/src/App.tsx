import Landing from './Landing';
import Operations from './Operations';
import Customer from './Customer';

export default function App() {
  const token = decodeURIComponent(window.location.hash.slice(1));
  if (window.location.pathname === '/operations' && token) return <Operations token={token} />;
  if (window.location.pathname === '/customer' && token) return <Customer token={token} />;
  return <Landing />;
}
