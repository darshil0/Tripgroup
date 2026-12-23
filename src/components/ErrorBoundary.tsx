import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught error:', error);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyMessage = 'Something went wrong while loading this view.';
    try {
      const parsed = JSON.parse(this.state.message);
      if (parsed?.error) {
        friendlyMessage = String(parsed.error);
      }
    } catch {
      if (this.state.message && this.state.message.length < 220) {
        friendlyMessage = this.state.message;
      }
    }

    return (
      <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center px-6">
        <div className="max-w-md w-full border border-white/10 bg-white/[0.03] rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center mx-auto mb-5">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-3xl italic tracking-tight mb-3">Unable to load view</h1>
          <p className="text-sm text-white/60 leading-relaxed mb-6">{friendlyMessage}</p>
          <button
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-brand text-white text-sm font-medium hover:bg-brand/90 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
