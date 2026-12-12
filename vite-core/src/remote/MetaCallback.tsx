import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';

export default function MetaCallback() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const error = params.get('error');
    const errorDescription = params.get('error_description');

    if (window.opener && !window.opener.closed) {
      if (code) {
        window.opener.postMessage({ type: 'META_OAUTH_CODE', code }, '*');
      } else if (error) {
        window.opener.postMessage({ type: 'META_OAUTH_ERROR', error: errorDescription || error }, '*');
      }
    }
    window.close();
  }, []);

  return (
    <div className="min-h-dvh bg-slate-950 text-white flex items-center justify-center">
      <div className="text-center">
        <Loader2 className="h-8 w-8 animate-spin mx-auto text-cyan-300" />
        <p className="mt-4 text-sm text-slate-300">Completing Meta connection…</p>
        <p className="mt-1 text-xs text-slate-500">This window will close automatically.</p>
      </div>
    </div>
  );
}