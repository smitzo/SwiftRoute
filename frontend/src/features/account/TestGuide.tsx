/** How to try email accounts by hand; shown on the entry page and the account page. */
export default function TestGuide({ open = true }: { open?: boolean }) {
  return (
    <details className="panel test-guide" open={open}>
      <summary className="panel-heading">
        <h2>Test it by hand with three emails</h2>
      </summary>
      <div className="section-body">
        <p className="muted">
          An email is one person everywhere: the same address is the dispatcher’s office, the
          driver’s route and the customer’s deliveries. Use made-up addresses such as the ones
          below.
        </p>
        <ol className="guide-steps">
          <li>
            <b>Dispatcher.</b> Create an account with <code>office@example.com</code> and open{' '}
            <b>Today’s office</b>.
          </li>
          <li>
            <b>Add a delivery.</b> Press <b>New delivery</b>. Enter the customer{' '}
            <code>customer@example.com</code> and the driver <code>driver@example.com</code> with
            their names, an address and a time inside the driver’s shift (09:00–18:00 unless you
            change it). To schedule one ahead, choose a later <b>Day</b> in the same form.
          </li>
          <li>
            <b>Driver.</b> Sign out, then sign in or create an account as{' '}
            <code>driver@example.com</code>. The stop is already under <b>Your route</b> for that
            day; open it to see the driver’s page.
          </li>
          <li>
            <b>Customer.</b> Sign out, then use <code>customer@example.com</code>. Open the delivery
            under <b>Your deliveries</b> and reply in your own words, e.g. “call after 4, leave it
            with security”.
          </li>
          <li>
            <b>Back to the office.</b> Sign in as <code>office@example.com</code> again. The reply
            waits under <b>To approve</b>; tick a line and the driver’s page shows it.
          </li>
        </ol>
        <p className="fine-print">
          Tip: open each person in a separate private window to stay signed in as all three. One
          email can also play every role: make yourself the driver and the customer. Sign-in asks
          for the email only, so anyone who types an address sees what belongs to it. Don’t use real
          addresses.
        </p>
      </div>
    </details>
  );
}
