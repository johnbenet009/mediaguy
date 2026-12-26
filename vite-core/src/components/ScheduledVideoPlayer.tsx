import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { getScheduledVideoPosition } from './scheduledVideoLogic.js';
import type { ScheduledVideoPlayback } from './scheduledVideo';

const STATUS_KEY = 'scheduledVideoPlaybackStatus';

export function ScheduledVideoPlayer({
  schedule,
  className = '',
  onFinish,
}: {
  schedule: ScheduledVideoPlayback;
  className?: string;
  onFinish: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let finished = false;
    let segmentLoopActive = false;
    video.volume = Math.max(0, Math.min(1, schedule.volume));
    const report = (status: 'completed' | 'failed', message?: string) => {
      if (finished) return;
      finished = true;
      try {
        localStorage.setItem(STATUS_KEY, JSON.stringify({ id: schedule.id, status, message, at: Date.now() }));
      } catch (error) {
        console.error('Could not report scheduled video playback status:', error);
      }
      onFinishRef.current();
    };
    const play = () => {
      void video.play().catch(error => {
        report('failed', error instanceof Error ? error.message : 'Playback was blocked by the display.');
      });
    };
    const seek = (seconds: number) => {
      try {
        video.currentTime = seconds;
      } catch (error) {
        report('failed', error instanceof Error ? error.message : 'Could not seek in the scheduled video.');
      }
    };
    const handleMetadata = () => {
      if (schedule.repeatMode === 'segment') {
        const segmentEnd = schedule.segmentEndSeconds === null
          ? video.duration
          : Math.min(video.duration, schedule.segmentEndSeconds);
        if (schedule.segmentStartSeconds < 0 || schedule.segmentStartSeconds >= segmentEnd) {
          report('failed', 'The loop start must be before the loop end and within the video.');
          return;
        }
      }
      const position = getScheduledVideoPosition(schedule, Date.now(), video.duration);
      if (position === null) {
        report('completed');
        return;
      }
      segmentLoopActive = schedule.repeatMode === 'segment' &&
        (Date.now() - schedule.startedAt) / 1000 >= video.duration;
      seek(position);
      if (!finished) play();
    };
    const handleTimeUpdate = () => {
      if (schedule.stopAt !== null && Date.now() >= schedule.stopAt) {
        report('completed');
        return;
      }
      if (!segmentLoopActive) return;
      const segmentEnd = schedule.segmentEndSeconds === null
        ? video.duration
        : Math.min(video.duration, schedule.segmentEndSeconds);
      if (video.currentTime >= segmentEnd) seek(schedule.segmentStartSeconds);
    };
    const handleEnded = () => {
      if (schedule.stopAt !== null && Date.now() >= schedule.stopAt) {
        report('completed');
      } else if (schedule.repeatMode === 'repeat') {
        seek(0);
        if (!finished) play();
      } else if (schedule.repeatMode === 'segment') {
        segmentLoopActive = true;
        seek(schedule.segmentStartSeconds);
        if (!finished) play();
      } else {
        report('completed');
      }
    };
    const handleError = () => report('failed', 'The selected video could not be loaded or decoded.');

    video.addEventListener('loadedmetadata', handleMetadata);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleError);
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) handleMetadata();

    return () => {
      video.removeEventListener('loadedmetadata', handleMetadata);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleError);
      video.pause();
    };
  }, [schedule]);

  const style: CSSProperties = {
    objectFit: schedule.fit === 'boxed' ? 'contain' : schedule.fit,
    backgroundColor: schedule.fit === 'boxed' ? '#000' : undefined,
  };

  return (
    <video
      ref={videoRef}
      src={schedule.src}
      crossOrigin="anonymous"
      muted={schedule.muted}
      playsInline
      preload="auto"
      className={`absolute inset-0 h-full w-full ${className}`}
      style={style}
    />
  );
}
