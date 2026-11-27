import Landing from './pages/Landing';
import Operations from './pages/Operations';
import Customer from './pages/Customer';

export default function App() {
  const token = window.location.hash.slice(1);
  if (window.location.pathname === '/operations' && token) return <Operations token={token} />;
  if (window.location.pathname === '/customer' && token) return <Customer token={token} />;
  return <Landing />;
}
