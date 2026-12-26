import { AlertTriangle, CheckCircle2, Loader2, Monitor, X } from 'lucide-react';

type OutputStatusStripProps = {
  state?: DisplayOutputState | null;
  error?: string | null;
  remoteConnected?: boolean;
  remoteRunning?: boolean;
  onDismissError?: () => void;
};

const statusLabel = (status: string) => {
  if (status === 'live') return 'Live';
  if (status === 'opening') return 'Opening';
  if (status === 'error') return 'Error';
  return 'Closed';
};

const statusIcon = (status: string) => {
  if (status === 'live') return <CheckCircle2 size={12} className="text-emerald-400" />;
  if (status === 'opening') return <Loader2 size={12} className="animate-spin text-sky-400" />;
  if (status === 'error') return <AlertTriangle size={12} className="text-red-400" />;
  return <Monitor size={12} className="text-slate-500" />;
};

export function OutputStatusStrip({ state, error: errorProp, remoteConnected, remoteRunning, onDismissError }: OutputStatusStripProps) {
  const outputs = Object.values(state?.outputs || {});
  const hasOutputs = outputs.length > 0;
  const error = errorProp || state?.lastError;

  return (
    <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-30 flex flex-wrap items-center justify-end gap-2 px-3 py-2 text-[10px]">
      {hasOutputs && (
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-slate-300 shadow-lg backdrop-blur">
          {outputs.map(output => (
            <span key={output.displayId} className="inline-flex items-center gap-1.5">
              {statusIcon(output.status)}
              <span className="font-semibold capitalize">{output.kind}</span>
              <span className="text-slate-500">Â·</span>
              <span>{statusLabel(output.status)}</span>
            </span>
          ))}
        </div>
      )}
      {typeof remoteRunning === 'boolean' && (
        <span className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 shadow-lg backdrop-blur ${
          remoteConnected
            ? 'border-emerald-800/70 bg-emerald-950/70 text-emerald-300'
            : 'border-slate-700/80 bg-slate-950/85 text-slate-400'
        }`}>
          {remoteConnected ? <CheckCircle2 size={12} /> : <Monitor size={12} />}
          Remote {remoteRunning ? (remoteConnected ? 'connected' : 'waiting') : 'off'}
        </span>
      )}
      {error && (
        <div className="pointer-events-auto flex max-w-lg items-center gap-2 rounded-full border border-red-800/70 bg-red-950/85 px-3 py-1.5 text-red-200 shadow-lg backdrop-blur">
          <AlertTriangle size={12} className="shrink-0" />
          <span className="truncate" title={error}>{error}</span>
          {onDismissError && (
            <button type="button" aria-label="Dismiss output error" onClick={onDismissError} className="shrink-0 rounded-full p-0.5 hover:bg-red-900/60">
              <X size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

