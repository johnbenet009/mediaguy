export function getPipCameraFrame(
  cameraFrames: Record<string, string>,
  sourceType: 'remote' | 'device' | 'color' | 'image' | 'video',
  cameraId?: string,
  deviceId?: string,
): string;
