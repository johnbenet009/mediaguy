export type NetworkCameraMode = 'auto' | 'video' | 'mjpeg' | 'iframe';

export function parseNetworkCameraUrl(input: string): URL | null;
export function getNetworkCameraMode(input: string, requestedMode?: NetworkCameraMode): Exclude<NetworkCameraMode, 'auto'>;
