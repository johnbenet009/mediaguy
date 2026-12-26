export type ScheduledVideoMode = 'takeover' | 'background';
export type ScheduledVideoRepeatMode = 'once' | 'repeat' | 'segment';
export type VideoScheduleStatus = 'scheduled' | 'playing' | 'completed' | 'missed' | 'failed' | 'cancelled';

export interface ScheduledVideoPlayback {
  id: string;
  name: string;
  src: string;
  mode: ScheduledVideoMode;
  repeatMode: ScheduledVideoRepeatMode;
  startedAt: number;
  stopAt: number | null;
  durationSeconds: number;
  segmentStartSeconds: number;
  segmentEndSeconds: number | null;
  muted: boolean;
  volume: number;
  fit: 'cover' | 'contain' | 'fill' | 'boxed';
}

export interface ScheduledVideoPlan {
  id: string;
  sourceId: string;
  itemIndex: number;
  sourceName: string;
  itemName: string;
  startsAt: number;
  mode: ScheduledVideoMode;
  repeatMode: ScheduledVideoRepeatMode;
  segmentStartSeconds: number;
  segmentEndSeconds: number | null;
  stopAt: number | null;
  durationSeconds: number;
  muted: boolean;
  volume: number;
  fit: 'cover' | 'contain' | 'fill' | 'boxed';
  status: VideoScheduleStatus;
  startedAt?: number;
  error?: string;
}

export type ScheduledVideoStartResult = { ok: true } | { ok: false; message: string };
