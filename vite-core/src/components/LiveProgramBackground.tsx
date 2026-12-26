import { ReadyTransition } from './ReadyTransition';
import { ProjectionBackground } from './ProjectionBackground';
import { RemoteCameraVideo } from '../remote/RemoteCameraVideo';
import type { useRemoteState } from '../remote/useRemoteState';
import type { ProjectionSettings } from './projectionSettings';

export function LiveProgramBackground({ settings, connection, includeBase = true }: { settings: ProjectionSettings; connection: ReturnType<typeof useRemoteState>; includeBase?: boolean }) {
  const mixer = settings.backgroundType === 'mixer' || settings.backgroundType === 'camera';
  const base = mixer ? { ...settings, backgroundType: 'color' as const, bgColor: '#000000' } : settings;
  return <>
    {includeBase && <ReadyTransition sourceKey={mixer ? "mixer-base" : `${base.backgroundType}:${base.bgColor}:${base.bgImage || ""}:${base.bgVideo || ""}`}><ProjectionBackground settings={base} className="z-0" /></ReadyTransition>}
    {mixer && <RemoteCameraVideo conn={connection} enabled className="absolute inset-0 z-0 h-full w-full object-cover" />}
    {mixer && settings.bgDim > 0 && <div className="absolute inset-0 z-[1] bg-black pointer-events-none" style={{ opacity: settings.bgDim / 100 }} />}
  </>;
}
