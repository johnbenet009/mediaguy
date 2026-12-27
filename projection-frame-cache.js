function createProjectionFrameCache(now = Date.now) {
    const frames = new Map();
    const demand = new Map();
    let revision = 0;
    const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 200;
    return {
        write(id, src) {
            if (!validId(id)) return false;
            if (src === null) { frames.delete(id); return true; }
            if (typeof src !== 'string' || src.length > 1500000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) return false;
            if (!frames.has(id) && frames.size >= 8) frames.delete(frames.keys().next().value);
            frames.set(id, { revision: ++revision, src, at: now() });
            return true;
        },
        read(id, since) {
            if (!validId(id)) return { frame: null, request: false };
            const time = now();
            const previous = demand.get(id);
            const request = previous === undefined || time - previous >= 500;
            if (request) {
                if (!demand.has(id) && demand.size >= 32) demand.delete(demand.keys().next().value);
                demand.set(id, time);
            }
            const frame = frames.get(id);
            return { request, frame: frame && frame.revision !== since && time - frame.at <= 3000 ? { revision: frame.revision, src: frame.src } : null };
        },
    };
}
module.exports = { createProjectionFrameCache };
