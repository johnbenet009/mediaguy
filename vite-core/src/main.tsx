import { StrictMode, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Routes, Route, useLocation } from 'react-router-dom';
import App from './App.tsx';
import TimerDisplay from './TimerDisplay.tsx';
import BibleProjection from './BibleProjection.tsx';
import RemoteHome from './remote/RemoteHome.tsx';
import RemoteTimerDisplay from './remote/RemoteTimerDisplay.tsx';
import RemoteTimerControl from './remote/RemoteTimerControl.tsx';
import RemoteTranscribeDisplay from './remote/RemoteTranscribeDisplay.tsx';
import RemoteTranscribeControl from './remote/RemoteTranscribeControl.tsx';
import RemoteBibleControl from './remote/RemoteBibleControl.tsx';
import RemoteSongControl from './remote/RemoteSongControl.tsx';
import RemoteCameraControl from './remote/RemoteCameraControl.tsx';
import MetaCallback from './remote/MetaCallback.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <ScrollToTop />
      <ErrorBoundary>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="/timer" element={<TimerDisplay />} />
        <Route path="/bible-projection" element={<BibleProjection />} />
        <Route path="/remote" element={<RemoteHome />} />
        <Route path="/remote/timer/display" element={<RemoteTimerDisplay />} />
        <Route path="/remote/timer/control" element={<RemoteTimerControl />} />
        <Route path="/remote/transcribe/display" element={<RemoteTranscribeDisplay />} />
        <Route path="/remote/transcribe/control" element={<RemoteTranscribeControl />} />
        <Route path="/remote/bible/control" element={<RemoteBibleControl />} />
        <Route path="/remote/songs/control" element={<RemoteSongControl />} />
        <Route path="/remote/cameras" element={<RemoteCameraControl />} />
        <Route path="/meta-callback" element={<MetaCallback />} />
      </Routes>
      </ErrorBoundary>
    </HashRouter>
  </StrictMode>
);