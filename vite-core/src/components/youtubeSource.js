export function parseYouTubeSource(input) {
    const value = typeof input === 'string' ? input.trim() : '';
    if (!value) return null;

    let url;
    try {
        url = new URL(value);
    } catch {
        return null;
    }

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

    const validId = value => /^[A-Za-z0-9_-]{6,}$/.test(value);
    videoId = validId(videoId) ? videoId : '';
    playlistId = validId(playlistId) ? playlistId : '';
    if (!videoId && !playlistId) return null;

    return { videoId, playlistId };
}

export function buildYouTubeEmbedUrl(input, loopMode = 'none', muted = true) {
    const parsed = parseYouTubeSource(input);
    if (!parsed) return '';

    const loop = loopMode === 'one' || loopMode === 'all';
    const params = new URLSearchParams({
        autoplay: '1',
        mute: muted ? '1' : '0',
        playsinline: '1',
        rel: '0',
        loop: loop ? '1' : '0',
        origin: 'https://mediaguy.app',
    });

    if (parsed.playlistId) params.set('list', parsed.playlistId);
    if (parsed.videoId && loop) params.set('playlist', parsed.videoId);

    const path = parsed.videoId || 'videoseries';
    return `https://www.youtube.com/embed/${path}?${params.toString()}`;
}
