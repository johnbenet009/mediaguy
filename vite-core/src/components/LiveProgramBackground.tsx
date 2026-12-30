
import { opacityOf } from './mixerColor';
import { ReadyTransition } from './ReadyTransition';
import { ProjectionBackground } from './ProjectionBackground';
import { RemoteCameraVideo } from '../remote/RemoteCameraVideo';
import type { useRemoteState } from '../remote/useRemoteState';
import type { ProjectionSettings } from './projectionSettings';

export function isTransparentProgram(connection:ReturnType<typeof useRemoteState>){
  const feed=connection.state.cameraMixer;
  return feed?.programSourceType==='color' && opacityOf(feed.programSolidColor)<100;
}

export function LiveProgramBackground({ settings, connection, textVisible = false, includeBase = true }: { settings: ProjectionSettings; connection: ReturnType<typeof useRemoteState>; textVisible?:boolean; includeBase?: boolean }) {
  const alpha = isTransparentProgram(connection);
  const mixer = alpha || settings.backgroundType === 'mixer' || settings.backgroundType === 'camera';
  const base = settings;
  return <>
    {includeBase && !mixer && <ReadyTransition sourceKey={`${base.backgroundType}:${base.bgColor}:${base.bgImage || ""}:${base.bgVideo || ""}`}><ProjectionBackground settings={base} className="z-0" /></ReadyTransition>}
    {mixer && <RemoteCameraVideo textVisible={textVisible} conn={connection} enabled className="absolute inset-0 z-0 h-full w-full object-cover" />}
    {mixer && !alpha && settings.bgDim > 0 && <div className="absolute inset-0 z-[1] bg-black pointer-events-none" style={{ opacity: settings.bgDim / 100 }} />}

  </>;
}
