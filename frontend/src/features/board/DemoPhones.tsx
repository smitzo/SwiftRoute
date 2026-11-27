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
  useEffect(() => {
    api<Case>(`/api/operations/deliveries/${deliveryId}/case`, token)
      .then((c) => setCustomer({ token: c.customer_token, name: c.delivery.customer_name }))
      .catch(() => setCustomer(null));
  }, [deliveryId, token]);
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
      ) : (
        <p className="muted">Loading the page…</p>
      )}
      <a className="text-button" href={src || '#'} target="_blank" rel="noreferrer">
        Open in a new tab
      </a>
    </aside>
  );
}
