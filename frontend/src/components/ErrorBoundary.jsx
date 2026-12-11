import { Component } from 'react';
import { ErrorState } from './ui/States.jsx';

/** Last line of defence: a rendering bug shows a recoverable message instead of a blank screen. */
export class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { if (import.meta.env.DEV) console.error('UI error:', error); } // eslint-disable-line no-console
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="card w-full max-w-md"><ErrorState title="Something went wrong" message="This page hit an unexpected problem. Reloading usually fixes it." onRetry={() => window.location.reload()} /></div>
      </div>
    );
  }
}
