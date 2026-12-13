import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `Access or sync error (${parsed.operationType || 'operation'}): ${parsed.error}`;
      }
    } catch {
      // Plain non-JSON error message
    }
    return { hasError: true, message: readable };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen vs-canvas flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-red-500/40 vs-surface p-6 space-y-4">
            <div className="flex items-center gap-3 vs-accent-red">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-base font-bold vs-text">Studio Recovery Required</h1>
            </div>
            <p className="text-sm vs-text-secondary leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reload VisualStage
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
