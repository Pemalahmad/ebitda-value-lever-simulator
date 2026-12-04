// Keeps one failed view (a render error, or a code chunk that could not load after a new release) from
// blanking the whole app. The rest of the page stays usable and the reader gets a way forward.
import React from 'react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prev) {
    // A different view gets a fresh start.
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunk = /dynamically imported module|Loading chunk|Failed to fetch|Importing a module script failed/i.test(String(this.state.error?.message));
    return <div className="view-error" role="alert">
      <h3>{chunk ? 'This view could not be loaded' : 'This view hit a problem'}</h3>
      <p>{chunk ? 'The app was probably updated while this tab was open, or the connection dropped. Reloading fetches the current version.'
        : 'The rest of the app still works. Reload the page, or go back to the overview.'}</p>
      <div className="row-actions">
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>Reload the page</button>
        {this.props.onHome && <button type="button" className="btn" onClick={this.props.onHome}>Back to overview</button>}
      </div>
    </div>;
  }
}
