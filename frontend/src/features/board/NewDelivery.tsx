import { useState, type FormEvent } from 'react';
import { api, errorText } from '../../lib/api';
import { goToOffice, officeLink } from '../../lib/account';
import type { Delivery, DriverLink } from '../../types/delivery';

const blank = {
  customer_email: '',
  customer_name: '',
  address: '',
  area: '',
  driver_email: '',
  driver_name: '',
  city: 'Pune',
  window_start: '',
  window_end: '',
  shift_start: '09:00',
  shift_end: '18:00',
};

/**
 * Add a delivery to this office, or schedule it on another day. People are named by email:
 * the same email is the same driver or customer everywhere, signed up or not.
 */
export default function NewDelivery({
  token,
  day,
  today,
  drivers,
  onAdded,
  onCancel,
}: {
  token: string;
  day: string;
  today: string;
  drivers: DriverLink[];
  onAdded: (deliveryId: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [form, setForm] = useState(blank);
  const [date, setDate] = useState(day);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: keyof typeof blank) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  // Only this day's drivers are known here; another day may not have them yet.
  const knownDriver =
    date === day
      ? drivers.find((d) => d.email && d.email === form.driver_email.trim().toLowerCase())
      : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      // Another day is another office: add it there and go to that day.
      const target = date === day ? token : (await officeLink(date)).token;
      const body = {
        ...form,
        customer_name: form.customer_name || null,
        driver_name: form.driver_name || null,
        window_start: form.window_start || null,
        window_end: form.window_end || null,
      };
      const created = await api<Delivery>('/api/operations/deliveries', target, body);
      if (target === token) await onAdded(created.id);
      else goToOffice(target);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className="panel new-delivery" onSubmit={(e) => void submit(e)}>
      <div className="panel-heading">
        <h2>New delivery</h2>
        <button type="button" className="text-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <div className="section-body">
        <label className="day-field">
          Day
          <input
            type="date"
            required
            value={date}
            min={today}
            onChange={(e) => setDate(e.target.value || day)}
          />
          <small>A later day schedules it in that day’s office.</small>
        </label>

        <fieldset className="unboxed">
          <legend>Customer</legend>
          <div className="form-grid">
            <label>
              Email
              <input
                type="email"
                required
                maxLength={254}
                value={form.customer_email}
                onChange={set('customer_email')}
                placeholder="customer@example.com"
              />
            </label>
            <label>
              Name
              <input
                maxLength={80}
                value={form.customer_name}
                onChange={set('customer_name')}
                placeholder="Needed for a new email"
              />
            </label>
            <label>
              Address
              <input
                required
                minLength={3}
                maxLength={240}
                value={form.address}
                onChange={set('address')}
                placeholder="12 Lake Road, Flat 4"
              />
            </label>
            <label>
              Area
              <input
                required
                minLength={2}
                maxLength={80}
                value={form.area}
                onChange={set('area')}
                placeholder="Baner"
              />
            </label>
          </div>
        </fieldset>

        <fieldset className="unboxed">
          <legend>Driver</legend>
          <div className="form-grid">
            <label>
              Email
              <input
                type="email"
                required
                maxLength={254}
                list="office-drivers"
                value={form.driver_email}
                onChange={set('driver_email')}
                placeholder="driver@example.com"
              />
              <datalist id="office-drivers">
                {drivers
                  .filter((d) => d.email)
                  .map((d) => (
                    <option key={d.id} value={d.email!}>
                      {d.name}
                    </option>
                  ))}
              </datalist>
            </label>
            <label>
              Name
              <input
                maxLength={80}
                value={form.driver_name}
                onChange={set('driver_name')}
                placeholder="Needed for a new email"
              />
            </label>
            {knownDriver ? (
              <p className="muted new-delivery-note">
                {knownDriver.name} already drives in {knownDriver.city} this day; the stop joins the
                end of that route.
              </p>
            ) : (
              <>
                <label>
                  City
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={form.city}
                    onChange={set('city')}
                  />
                </label>
                <div className="time-pair">
                  <label>
                    Shift from
                    <input
                      type="time"
                      required
                      value={form.shift_start}
                      onChange={set('shift_start')}
                    />
                  </label>
                  <label>
                    to
                    <input
                      type="time"
                      required
                      value={form.shift_end}
                      onChange={set('shift_end')}
                    />
                  </label>
                </div>
              </>
            )}
          </div>
        </fieldset>

        <fieldset className="unboxed">
          <legend>
            Delivery time <small>optional; inside the driver’s shift</small>
          </legend>
          <div className="time-pair">
            <label>
              From
              <input type="time" value={form.window_start} onChange={set('window_start')} />
            </label>
            <label>
              To
              <input type="time" value={form.window_end} onChange={set('window_end')} />
            </label>
          </div>
        </fieldset>

        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        <div className="actions">
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Adding…' : date === day ? 'Add delivery' : `Schedule for ${date}`}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </form>
  );
}
