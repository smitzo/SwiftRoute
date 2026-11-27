import { lazy, Suspense } from 'react';
import Landing from './pages/Landing';
import Operations from './pages/Operations';
import Customer from './pages/Customer';

const DesignStudio = lazy(() => import('./features/designs/DesignStudio'));

export default function App() {
  if (window.location.pathname.startsWith('/designs')) {
    return (
      <Suspense fallback={<main className="initial">Opening the design previews…</main>}>
        <DesignStudio />
      </Suspense>
    );
  }
  const token = window.location.hash.slice(1);
  if (window.location.pathname === '/operations' && token) return <Operations token={token} />;
  if (window.location.pathname === '/customer' && token) return <Customer token={token} />;
  return <Landing />;
}
