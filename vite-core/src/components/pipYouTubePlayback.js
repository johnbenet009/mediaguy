import { cueTime, createYouTubeCue, matchesYouTubeCue } from './youtubePlayback.js';

export function pipPlayerViewport(width, height) {
    if (!(width > 0 && height > 0)) return null;
    const scale = Math.min(1, width / 200, height / 200);
    return { width: Math.max(200, width / scale), height: Math.max(200, height / scale), scale };
}

export function selectPipCue(sourceId, url, liveCue, draftStatus, now = Date.now()) {
    if (matchesYouTubeCue(liveCue, sourceId, url)) return liveCue;
    return createYouTubeCue(sourceId, url, draftStatus, now);
}

export function updatePipCue(previous, sourceId, url, status, now = Date.now()) {
    if (!status?.ready || ![0, 1, 2].includes(status.state)) return previous;
    const playing = status.state === 1;
    if (matchesYouTubeCue(previous, sourceId, url) && previous.playing === playing && previous.index === status.index &&
        Math.abs(cueTime(previous, now) - status.time) <= 1.5 && now - previous.at <= 4000) return previous;
    return {...createYouTubeCue(sourceId, url, status, now), playing};
}
