import { useEffect, useRef } from 'react';
import type { ProjectionSettings } from './projectionSettings';

interface ProjectionBackgroundProps {
  settings: ProjectionSettings;
  className?: string;
  live?: boolean;
}

export function ProjectionBackground({ settings, className = '', live = true }: ProjectionBackgroundProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!live || settings.backgroundType !== 'camera') return;
    let active = true;
    let stream: MediaStream | null = null;
    const videoElement = videoRef.current;
    void navigator.mediaDevices?.getUserMedia({
      video: settings.cameraDeviceId ? { deviceId: { exact: settings.cameraDeviceId } } : true,
      audio: false,
    }).then(cameraStream => {
      if (!active) {
        cameraStream.getTracks().forEach(track => track.stop());
        return;
      }
      stream = cameraStream;
      if (videoElement) {
        videoElement.srcObject = cameraStream;
        void videoElement.play().catch(() => undefined);
      }
    }).catch(error => console.error('Could not start projection camera background:', error));

    return () => {
      active = false;
      stream?.getTracks().forEach(track => track.stop());
      if (videoElement) videoElement.srcObject = null;
    };
  }, [settings.backgroundType, settings.cameraDeviceId, live]);

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} style={{ backgroundColor: settings.backgroundType === 'transparent' ? 'transparent' : settings.bgColor }}>
      {settings.backgroundType === 'image' && settings.bgImage && <img src={settings.bgImage} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      {live && settings.backgroundType === 'video' && settings.bgVideo && <video src={settings.bgVideo} autoPlay muted loop playsInline className="absolute inset-0 h-full w-full object-cover" />}
      {live && settings.backgroundType === 'camera' && <video ref={videoRef} autoPlay muted playsInline className="absolute inset-0 h-full w-full object-cover" style={{ transform: `scale(${settings.cameraFlipHorizontal ? -1 : 1}, ${settings.cameraFlipVertical ? -1 : 1})` }} />}
      {['image', 'video', 'camera'].includes(settings.backgroundType) && <div className="absolute inset-0 bg-black" style={{ opacity: settings.bgDim / 100 }} />}
    </div>
  );
}
