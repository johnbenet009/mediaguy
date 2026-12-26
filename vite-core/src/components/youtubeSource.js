export function parseYouTubeSource(input) {
    const value = typeof input === 'string' ? input.trim() : '';
    if (!value) return null;

    let url;
    try {
        url = new URL(value);
    } catch {
        return null;
    }

    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null;

    const hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    const isYouTube = hostname === 'youtube.com' || hostname === 'm.youtube.com' ||
        hostname === 'youtube-nocookie.com' || hostname === 'youtu.be';
    if (!isYouTube) return null;

    let videoId = '';
    let playlistId = url.searchParams.get('list') || '';

    if (hostname === 'youtu.be') {
        videoId = url.pathname.split('/').filter(Boolean)[0] || '';
    } else if (url.pathname === '/playlist') {
        playlistId = url.searchParams.get('list') || '';
    } else if (url.pathname === '/watch') {
        videoId = url.searchParams.get('v') || '';
    } else {
        const segments = url.pathname.split('/').filter(Boolean);
        if (['embed', 'shorts', 'live'].includes(segments[0])) videoId = segments[1] || '';
    }

    videoId = /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : '';
    playlistId = /^[A-Za-z0-9_-]{6,150}$/.test(playlistId) ? playlistId : '';
    if (!videoId && !playlistId) return null;

    return { videoId, playlistId };
}

export function buildYouTubeEmbedUrl(input, loopMode = 'none', muted = true, options = {}) {
    const parsed = parseYouTubeSource(input);
    if (!parsed) return '';

    const loop = loopMode === 'one' || loopMode === 'all';
    const params = new URLSearchParams({
        autoplay: options.autoplay === false ? '0' : '1',
        mute: muted ? '1' : '0',
        playsinline: '1',
        rel: '0',
        loop: loop ? '1' : '0',
    });
    if (options.origin && /^https?:\/\//.test(options.origin)) params.set('origin', options.origin);
    if (parsed.playlistId && (loopMode !== 'one' || !parsed.videoId)) {
        params.set('listType', 'playlist');
        params.set('list', parsed.playlistId);
    } else if (parsed.videoId && loop) {
        params.set('playlist', parsed.videoId);
    }

    const path = parsed.videoId || 'videoseries';
    return `https://www.youtube.com/embed/${path}?${params.toString()}`;
}
