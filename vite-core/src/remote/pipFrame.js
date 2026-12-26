export const getPipCameraFrame = (cameraFrames, sourceType, cameraId, deviceId) => {
  if (sourceType === 'remote' && cameraId) {
    return cameraFrames[`remote:${cameraId}`] || cameraFrames[cameraId] || '';
  }
  if (sourceType === 'device' && deviceId) {
    return cameraFrames[`device:${deviceId}`] || '';
  }
  return '';
};
