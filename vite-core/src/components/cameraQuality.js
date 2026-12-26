export function cameraEncoding(width, height, fps = 30) {
  const pixels = Math.max(1, width * height);
  const rate = Math.min(30, Math.max(10, fps || 30));
  const maxBitrate = Math.round(Math.max(1500000, Math.min(32000000, pixels * rate * 0.16)));
  return { maxBitrate, maxFramerate: rate, scaleResolutionDownBy: 1 };
}

export async function tuneVideoSender(sender, quality) {
  if (sender.track?.kind !== 'video') return;
  const settings = sender.track.getSettings();
  const encoding = cameraEncoding(settings.width || quality.width, settings.height || quality.height, settings.frameRate || quality.fps);
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) return;
  parameters.encodings = parameters.encodings.map(item => ({ ...item, ...encoding }));
  parameters.degradationPreference = 'maintain-resolution';
  try { await sender.setParameters(parameters); }
  catch { try { delete parameters.degradationPreference; await sender.setParameters(parameters); } catch {} }
}

export function fitCameraFrame(width, height, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
