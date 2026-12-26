const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

function createYouTubePlayerServer(directory) {
    let server;
    let pending;
    let origin = '';
    const files = {
        '/youtube-player.html': ['player.html', 'text/html; charset=utf-8'],
        '/youtube-player.js': ['player.js', 'text/javascript; charset=utf-8'],
    };

    function start() {
        if (origin) return Promise.resolve(origin + '/youtube-player.html');
        if (pending) return pending;
        pending = new Promise((resolve, reject) => {
            const instance = http.createServer((request, response) => {
                const pathname = (request.url || '').split('?')[0];
                const resource = files[pathname];
                if (!origin || request.headers.host !== new URL(origin).host || request.method !== 'GET' || !Object.hasOwn(files, pathname) || !resource) {
                    response.writeHead(404).end();
                    return;
                }
                try {
                    const body = fs.readFileSync(path.join(directory, resource[0]));
                    response.writeHead(200, {
                        'Content-Type': resource[1],
                        'Cache-Control': 'no-store',
                        'Referrer-Policy': 'strict-origin-when-cross-origin',
                        'X-Content-Type-Options': 'nosniff',
                        'Content-Security-Policy': "default-src 'none'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com; style-src 'unsafe-inline'; img-src https://i.ytimg.com; connect-src https://www.youtube.com",
                    }).end(body);
                } catch {
                    response.writeHead(500).end('Player unavailable');
                }
            });
            server = instance;
            instance.once('error', error => { server = undefined; pending = undefined; reject(error); });
            instance.listen(0, '127.0.0.1', () => {
                origin = 'http://127.0.0.1:' + instance.address().port;
                pending = undefined;
                resolve(origin + '/youtube-player.html');
            });
        });
        return pending;
    }

    function stop() {
        server?.close();
        server?.closeAllConnections?.();
        server = undefined;
        origin = '';
        pending = undefined;
    }

    function identifyEmbedRequest(details, appId) {
        const headers = { ...details.requestHeaders };
        if (!origin || details.resourceType !== 'subFrame') return headers;
        try {
            const target = new URL(details.url);
            if (target.origin !== 'https://www.youtube.com' || !target.pathname.startsWith('/embed/')) return headers;
            const referrerKey = Object.keys(headers).find(key => key.toLowerCase() === 'referer');
            const referrer = new URL((referrerKey ? headers[referrerKey] : '') || details.referrer || '');
            if (referrer.origin !== origin) return headers;
            if (referrerKey) delete headers[referrerKey];
            headers.Referer = 'https://' + appId + '/';
        } catch {
            return headers;
        }
        return headers;
    }

    return { start, stop, identifyEmbedRequest };
}

module.exports = { createYouTubePlayerServer };
