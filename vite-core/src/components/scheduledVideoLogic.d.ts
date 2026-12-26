import type { ScheduledVideoPlayback } from './scheduledVideo';

export function getScheduledVideoPosition(
  schedule: ScheduledVideoPlayback,
  now: number,
  duration: number,
): number | null;
