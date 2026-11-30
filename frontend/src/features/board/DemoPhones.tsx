import { useEffect, useState } from 'react';
import { api, customerLink, driverLink } from '../../lib/api';
import type { Case } from '../../types/delivery';

/**
 * The real customer and driver pages, framed beside the office so a reviewer can follow one
 * reply from the customer's phone to the driver's. Nothing here is simulated.
 */
export default function DemoPhones({
  token,
  deliveryId,
  driverToken,
}: {
  token: string;
  deliveryId: string;
  driverToken?: string | null;
}) {
  const [tab, setTab] = useState<'customer' | 'driver'>('customer');
  const [customer, setCustomer] = useState<{ token: string; name: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    // Paging quickly through records must not let an older answer frame the wrong customer.
    let current = true;
    setCustomer(null);
    setFailed(false);
    api<Case>(`/api/operations/deliveries/${deliveryId}/case`, token)
      .then(
        (c) => current && setCustomer({ token: c.customer_token, name: c.delivery.customer_name }),
      )
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [deliveryId, token, attempt]);
  const src =
    tab === 'customer'
      ? customer && customerLink(customer.token)
      : driverToken && driverLink(driverToken);
  return (
    <aside className="phones" aria-label="Customer and driver phones">
      <div className="phone-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'customer'} onClick={() => setTab('customer')}>
          Customer{customer ? ` · ${customer.name.split(' ')[0]}` : ''}
        </button>
        <button role="tab" aria-selected={tab === 'driver'} onClick={() => setTab('driver')}>
          Driver
        </button>
      </div>
      {src ? (
        <iframe
          key={src}
          className="phone-frame"
          src={src}
          title={tab === 'customer' ? 'Customer page' : 'Driver page'}
        />
      ) : tab === 'customer' && failed ? (
        <p className="muted">
          The customer page did not load.{' '}
          <button className="text-button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      ) : (
        <p className="muted">Loading the page…</p>
      )}
      {src && (
        <a className="text-button" href={src} target="_blank" rel="noreferrer">
          Open in a new tab
        </a>
      )}
    </aside>
  );
}
