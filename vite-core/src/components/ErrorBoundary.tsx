import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
  stack: string;
  recovered: boolean;
}

const RECOVERABLE_STORAGE_KEYS = [
  'timerState',
  'timerDeadline',
  'programs',
  'categories',
  'bibleProjectionData',
  'activeProjection',
  'remoteCameraMixer',
  'scheduledVideoPlayback',
  'extraTime',
  'alertState',
];

// Last-resort safety net: without this, any uncaught render/effect error
// unmounts the entire React tree — including the custom title bar — leaving
// a blank frameless window with no way to close or reload it.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, stack: '', recovered: false };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('MediaGuy crashed but was caught by the error boundary:', error, info.componentStack);
    this.setState({ stack: info.componentStack || '' });
  }

  private recoverWorkspace = () => {
    const backupKey = `mediaguy.recoveryBackup.${Date.now()}`;
    try {
      const backup: Record<string, string | null> = {};
      for (const key of RECOVERABLE_STORAGE_KEYS) {
        backup[key] = localStorage.getItem(key);
        localStorage.removeItem(key);
      }
      localStorage.setItem(backupKey, JSON.stringify(backup));
      this.setState({ recovered: true });
    } catch (storageError) {
      console.error('Could not back up and reset workspace state:', storageError);
    }
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-900 p-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-950 p-6 text-center shadow-2xl">
          <div className="text-4xl leading-none" aria-hidden="true">⚠️</div>
          <h1 className="mt-3 text-lg font-bold">MediaGuy ran into a problem</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            The screen you were on hit an unexpected error. Your saved songs, programs and settings are stored separately and should be safe. Reloading usually fixes it.
          </p>
          <pre className="mt-3 max-h-20 overflow-hidden whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-left font-mono text-[10px] leading-relaxed text-rose-300">
            {String(this.state.error.message || this.state.error).slice(0, 400)}
          </pre>
          {this.state.stack && (
            <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-left font-mono text-[9px] leading-relaxed text-slate-400">
              {this.state.stack.slice(0, 1500)}
            </pre>
          )}
          {this.state.recovered && (
            <p className="mt-3 text-xs text-emerald-300">Workspace state was reset. A backup was saved before recovery.</p>
          )}
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 flex-1 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 text-sm font-bold text-white shadow-lg transition hover:brightness-110 active:scale-[0.98]"
            >
              Reload app
            </button>
            <button
              type="button"
              onClick={this.recoverWorkspace}
              className="h-10 flex-1 rounded-lg border border-amber-700 bg-amber-950/40 text-sm font-semibold text-amber-200 transition hover:border-amber-500 active:scale-[0.98]"
            >
              Reset workspace state
            </button>
            <button
              type="button"
              onClick={() => window.electronAPI?.windowClose?.()}
              className="h-10 flex-1 rounded-lg border border-slate-700 bg-slate-900 text-sm font-semibold text-slate-200 transition hover:border-slate-500 active:scale-[0.98]"
            >
              Close window
            </button>
          </div>
        </div>
      </div>
    );
  }
}
