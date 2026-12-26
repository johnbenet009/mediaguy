export function parseNetworkCameraUrl(input) {
    const value = typeof input === 'string' ? input.trim() : '';
    if (!value) return null;
    try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol)) return null;
        return url;
    } catch {
        return null;
    }
}

export function getNetworkCameraMode(input, requestedMode = 'auto') {
    if (requestedMode !== 'auto') return requestedMode;
    const url = parseNetworkCameraUrl(input);
    if (!url) return 'video';
    const value = `${url.pathname}${url.search}`.toLowerCase();
    if (/(\.mjpg|\.mjpeg|\/mjpg|\/mjpeg|action=stream|cgi-bin\/video)/i.test(value)) return 'mjpeg';
    if (/(\.html?|\/viewer|\/webcam|\/camera|\/index)/i.test(value)) return 'iframe';
    return 'video';
}
