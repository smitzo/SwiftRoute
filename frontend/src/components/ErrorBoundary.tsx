import { Component, type ReactNode } from 'react';

/** An unexpected error shows a way on instead of a blank page. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash" role="alert">
        <h1>Something went wrong on this page</h1>
        <p>Your work is saved on the server. Reload to carry on.</p>
        <p className="crash-actions">
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a className="btn" href="/">
            Back to the start
          </a>
        </p>
      </main>
    );
  }
}
