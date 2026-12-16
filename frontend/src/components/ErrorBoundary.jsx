import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidMount() {
    if (!this.props.inline) {
      window.addEventListener('error', this.handleGlobalError);
      window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
    }
  }

  componentWillUnmount() {
    if (!this.props.inline) {
      window.removeEventListener('error', this.handleGlobalError);
      window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
    }
  }

  componentDidCatch(error, errorInfo) {
    console.error('Unhandled UI error:', error, errorInfo);
    // Future: Send to Sentry/LogRocket here
  }

  handleGlobalError = (event) => {
    const msg = event?.message || event?.error?.message || '';
    const name = event?.error?.name || '';
    if (name === 'AbortError' || name === 'NotAllowedError' ||
        msg.includes('play()') || msg.includes('media') ||
        msg.includes("user didn't interact") || msg.includes('not allowed') ||
        msg.includes('ResizeObserver') || msg.includes('Script error')) {
      return;
    }
    console.error('Captured global window error:', event.error || msg);
  };

  handleUnhandledRejection = (event) => {
    event.preventDefault();
    console.warn('Captured unhandled async promise rejection:', event.reason);
  };

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  renderFallback() {
    const { inline } = this.props;

    if (inline) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[40vh] px-6 py-12 text-center">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-secondary/20 border border-secondary/40 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-secondary" />
          </div>
          <h2 className="text-lg font-black text-foreground mb-1">Something went wrong</h2>
          <p className="text-sm text-muted-foreground mb-6 max-w-sm">
            This section failed to load. You can try again or go back home.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={this.handleRetry}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-black text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Try Again
            </button>
            <button
              onClick={this.handleGoHome}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-[#26322B] bg-white dark:bg-[#19231F] px-5 py-2.5 text-sm font-black text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-[#26322B] transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              Go Home
            </button>
          </div>
          {process.env.NODE_ENV === 'development' && this.state.error && (
            <details className="mt-4 text-left w-full max-w-sm">
              <summary className="text-xs text-muted-foreground cursor-pointer">Error Details</summary>
              <pre className="mt-2 text-xs text-destructive bg-destructive/5 p-3 rounded-md overflow-auto max-h-40">
                {this.state.error.toString()}
              </pre>
            </details>
          )}
        </div>
      );
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground px-6 py-12 font-sans">
        <div className="max-w-lg w-full text-center space-y-7 rounded-2xl border border-border bg-card text-card-foreground px-6 py-8 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-full bg-secondary/20 border border-secondary/40 flex items-center justify-center">
            <AlertTriangle className="w-8 h-8 text-secondary" />
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary font-black mb-2">DurgaShakti Foils</p>
            <h2 className="text-2xl font-black text-foreground mb-2">We hit an unexpected issue</h2>
            <p className="text-sm text-muted-foreground font-medium leading-6">
              The page could not continue safely. Please retry, or return home and continue from a fresh screen.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={this.handleRetry}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-black text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Try Again
            </button>
            <button
              onClick={this.handleGoHome}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-[#26322B] bg-white dark:bg-[#19231F] px-6 py-3 text-sm font-black text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-[#26322B] transition-colors"
            >
              <Home className="w-4 h-4" />
              Go Home
            </button>
          </div>
          {process.env.NODE_ENV === 'development' && this.state.error && (
            <details className="mt-4 text-left">
              <summary className="text-xs text-muted-foreground cursor-pointer">Error Details</summary>
              <pre className="mt-2 text-xs text-destructive bg-destructive/5 p-3 rounded-md overflow-auto max-h-40">
                {this.state.error.toString()}
              </pre>
            </details>
          )}
        </div>
      </div>
    );
  }

  render() {
    if (this.state.hasError) {
      return this.renderFallback();
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
