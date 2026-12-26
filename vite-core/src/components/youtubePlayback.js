export function cueTime(anchor, now = Date.now()) {
  if (!anchor || !Number.isFinite(anchor.time)) return 0;
  const elapsed = anchor.playing && Number.isFinite(anchor.at) ? Math.max(0, (now - anchor.at) / 1000) : 0;
  const time = Math.max(0, anchor.time + elapsed);
  return Number.isFinite(anchor.duration) && anchor.duration > 0 ? Math.min(anchor.duration, time) : time;
}

export function createYouTubeCue(sourceId, url, status, now = Date.now()) {
  return {
    sourceId, url, time: status?.ready && Number.isFinite(status.time) ? Math.max(0,status.time) : 0,
    duration: status?.ready && Number.isFinite(status.duration) ? Math.max(0,status.duration) : 0,
    index: status?.ready && Number.isInteger(status.index) ? Math.max(0,status.index) : 0,
    playing: true, at: now,
  };
}

export function matchesYouTubeCue(cue, sourceId, url) {
  return Boolean(cue && cue.sourceId === sourceId && cue.url === url);
}
