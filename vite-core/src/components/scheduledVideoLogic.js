export const getScheduledVideoPosition = (schedule, now, duration) => {
  if (!Number.isFinite(schedule.startedAt) || !Number.isFinite(now) || !Number.isFinite(duration) || duration <= 0) return null;
  if (schedule.stopAt !== null && now >= schedule.stopAt) return null;

  const elapsed = (now - schedule.startedAt) / 1000;
  if (elapsed < 0) return null;
  if (schedule.repeatMode === 'once') return elapsed < duration ? elapsed : null;
  if (schedule.repeatMode === 'repeat') return elapsed % duration;
  if (schedule.repeatMode !== 'segment') return null;

  const start = Math.max(0, schedule.segmentStartSeconds);
  const end = schedule.segmentEndSeconds === null ? duration : Math.min(duration, schedule.segmentEndSeconds);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null;
  if (elapsed < duration) return elapsed;
  return start + ((elapsed - duration) % (end - start));
};
