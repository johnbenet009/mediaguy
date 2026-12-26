export const DEFAULT_PHONE_CONTROL = { facing: 'environment', zoom: 1, min: 1, max: 3, step: 0.1, mode: 'digital', digitalZoom: 1, busy: false, error: '' };

export function clampZoom(value, min = 1, max = 3, step = 0.1) {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, Number((min + Math.round((value - min) / step) * step).toFixed(3))));
}

export function normalizePhoneControl(value) {
    if (!value || !['user', 'environment'].includes(value.facing) || !['native', 'digital'].includes(value.mode)) return null;
    const mode = value.mode;
    const min = mode === 'native' && Number.isFinite(value.min) ? Math.max(0.1, Math.min(8, value.min)) : 1;
    const max = mode === 'native' && Number.isFinite(value.max) ? Math.max(min, Math.min(8, value.max)) : 3;
    const step = mode === 'native' && Number.isFinite(value.step) && value.step > 0 ? Math.min(1, Math.max(0.01, value.step)) : 0.1;
    return {
        facing: value.facing, mode, min, max, step,
        ...(typeof value.deviceId === 'string' ? {deviceId: value.deviceId.slice(0,512)} : {}),
        ...(Array.isArray(value.devices) ? {devices: value.devices.filter(d=>d && typeof d.id==='string' && typeof d.label==='string').slice(0,24).map(d=>({id:d.id.slice(0,512),label:d.label.slice(0,120)}))} : {}),
        zoom: clampZoom(value.zoom, min, max, step),
        digitalZoom: mode === 'digital' ? clampZoom(value.digitalZoom, 1, 3) : 1,
        busy: value.busy === true,
        error: typeof value.error === 'string' ? value.error.slice(0, 150) : '',
    };
}

export function describePhoneTrack(track, facing) {
    let capabilities = {};
    let settings = {};
    try { capabilities = track.getCapabilities?.() || {}; settings = track.getSettings?.() || {}; } catch { void 0; }
    const actualFacing = ['user', 'environment'].includes(settings.facingMode) ? settings.facingMode : facing;
    const range = capabilities.zoom;
    if (range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.max > range.min) {
        return normalizePhoneControl({facing: actualFacing, mode: 'native', min: range.min, max: range.max, step: range.step, zoom: Number.isFinite(settings.zoom) ? settings.zoom : Math.max(1, range.min)});
    }
    return {...DEFAULT_PHONE_CONTROL, facing: actualFacing};
}

export async function applyPhoneZoom(track, control, requested) {
    const zoom = clampZoom(requested, control.min, control.max, control.step);
    if (control.mode === 'digital') return {...control, zoom, digitalZoom: zoom, error: ''};
    try {
        const constraints = track.getConstraints?.() || {};
        const advanced = [...(constraints.advanced || []).filter(item => !Object.hasOwn(item, 'zoom')), {zoom}];
        await track.applyConstraints({...constraints, advanced});
        const actual = track.getSettings?.().zoom;
        if (!Number.isFinite(actual) || Math.abs(actual - zoom) > Math.max(control.step, 0.05)) throw new Error('Zoom not applied');
        return {...control, zoom: clampZoom(actual, control.min, control.max, control.step), error: ''};
    } catch {
        const actual = track.getSettings?.().zoom;
        if (Number.isFinite(actual) && Math.abs(actual - 1) > 0.05) return {...control, zoom: clampZoom(actual, control.min, control.max, control.step), error: 'Camera zoom is limited on this phone.'};
        const digitalZoom = clampZoom(requested);
        return {...DEFAULT_PHONE_CONTROL, facing: control.facing, devices: control.devices, deviceId: control.deviceId, zoom: digitalZoom, digitalZoom};
    }
}

export function cropForZoom(width, height, factor) {
    const zoom = Number.isFinite(factor) ? Math.max(1, Math.min(3, factor)) : 1;
    const w = width / zoom, h = height / zoom;
    return {x: (width-w)/2, y: (height-h)/2, width: w, height: h};
}
