import { useEffect, useState } from 'react';

export function useDisplayLaunchSplash(suppress = false) {
  const startupSplashRequested = new URLSearchParams(window.location.search).get('startupSplash') === '1';
  const [visible, setVisible] = useState(startupSplashRequested && !suppress);

  useEffect(() => {
    if (suppress) {
      setVisible(false);
      return;
    }
    if (!startupSplashRequested || suppress) return;
    const timeout = window.setTimeout(() => setVisible(false), 2000);
    return () => window.clearTimeout(timeout);
  }, [startupSplashRequested, suppress]);

  return visible;
}
