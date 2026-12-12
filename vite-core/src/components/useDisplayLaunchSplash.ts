import { useEffect, useState } from 'react';

export function useDisplayLaunchSplash() {
  const startupSplashRequested = new URLSearchParams(window.location.search).get('startupSplash') === '1';
  const [visible, setVisible] = useState(startupSplashRequested);

  useEffect(() => {
    if (!startupSplashRequested) return;
    const timeout = window.setTimeout(() => setVisible(false), 2000);
    return () => window.clearTimeout(timeout);
  }, [startupSplashRequested]);

  return visible;
}
