import { useEffect, useState } from 'react';

export function useLocalCameraFrame(sourceId: string, enabled: boolean) {
  const [frame, setFrame] = useState<{ id: string; src: string } | null>(null);
  useEffect(() => {
    if (!enabled || !sourceId || !window.electronAPI?.readLocalCameraFrame) return;
    let active = true;
    let revision = 0;
    let timer: number | undefined;
    let lastFrameAt = 0;
    const poll = async () => {
      try {
        const result = await window.electronAPI?.readLocalCameraFrame?.(sourceId, revision);
        if (!active) return;
        if (result) {
          revision = result.revision;
          lastFrameAt = Date.now();
          setFrame({ id: sourceId, src: result.src });
        } else if (lastFrameAt && Date.now() - lastFrameAt > 3000) {
          lastFrameAt = 0;
          setFrame(null);
        }
      } catch { if (!active) return; }
      if (active) timer = window.setTimeout(poll, 70);
    };
    void poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
      setFrame(null);
    };
  }, [sourceId, enabled]);
  return enabled && frame?.id === sourceId ? frame.src : '';
}
