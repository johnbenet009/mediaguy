import { confirmAction, notifyAction } from './components/actionDialog';
import { StrictMode, Suspense, lazy, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Routes, Route, useLocation } from 'react-router-dom';
const ConfidenceMonitor = lazy(() => import('./components/ConfidenceMonitor'));
const App = lazy(() => import('./App.tsx'));
const TimerDisplay = lazy(() => import('./TimerDisplay.tsx'));
const BibleProjection = lazy(() => import('./BibleProjection.tsx'));
const RemoteHome = lazy(() => import('./remote/RemoteHome.tsx'));
const RemoteTimerDisplay = lazy(() => import('./remote/RemoteTimerDisplay.tsx'));
const RemoteTimerControl = lazy(() => import('./remote/RemoteTimerControl.tsx'));
const RemoteTranscribeDisplay = lazy(() => import('./remote/RemoteTranscribeDisplay.tsx'));
const RemoteMixer = lazy(() => import('./remote/RemoteMixer.tsx'));
const RemoteTranscribeControl = lazy(() => import('./remote/RemoteTranscribeControl.tsx'));
const RemoteBibleControl = lazy(() => import('./remote/RemoteBibleControl.tsx'));
const RemoteSongControl = lazy(() => import('./remote/RemoteSongControl.tsx'));
const RemoteCameraControl = lazy(() => import('./remote/RemoteCameraControl.tsx'));
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';
import { initializeDurableWorkspace } from './components/durableWorkspace';

if (window.location.hash === '' || window.location.hash === '#/') {
  localStorage.removeItem('pendingTranscribeBibleReference');
}

export function ScrollToTop() {
  const { pathname, search } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [pathname, search]);

  return null;
}

if (location.hash === '' || location.hash === '#/') {
  window.electronAPI?.onOperatorDialog?.(async request => {
    let accepted = false;
    try {
      if (request.mode === 'notice') await notifyAction(request.message, request.title);
      else accepted = await confirmAction(request.message, { title: request.title, confirmLabel: request.confirmLabel });
    } finally {
      window.electronAPI?.respondOperatorDialog?.(request.id, accepted);
    }
  });
}

async function start() {
  if (location.hash === '' || location.hash === '#/') await initializeDurableWorkspace();
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <ScrollToTop />
      <ErrorBoundary>
      <Suspense fallback={<div className="fixed inset-0 bg-slate-950" />}>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/confidence" element={<ConfidenceMonitor />} />
        <Route path="/timer" element={<TimerDisplay />} />
        <Route path="/bible-projection" element={<BibleProjection />} />
        <Route path="/remote" element={<RemoteHome />} />
        <Route path="/remote/timer/display" element={<RemoteTimerDisplay />} />
        <Route path="/remote/timer/control" element={<RemoteTimerControl />} />
        <Route path="/remote/transcribe/display" element={<RemoteTranscribeDisplay />} />
        <Route path="/remote/mixer" element={<RemoteMixer />} />
        <Route path="/remote/transcribe/control" element={<RemoteTranscribeControl />} />
        <Route path="/remote/bible/control" element={<RemoteBibleControl />} />
        <Route path="/remote/songs/control" element={<RemoteSongControl />} />
        <Route path="/remote/cameras" element={<RemoteCameraControl />} />
      </Routes>
      </Suspense>
      </ErrorBoundary>
    </HashRouter>
  </StrictMode>
);
}
void start();
