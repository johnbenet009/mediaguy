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

export function localRelayEncoding(settings, quality, adaptiveScale = 1) {
  const width = settings.width || quality.width;
  const height = settings.height || quality.height;
  const fps = Math.min(settings.frameRate || quality.fps, quality.fps);
  const scale = Math.max(1, Math.max(width, height) / Math.max(quality.width, quality.height), Math.min(width, height) / Math.min(quality.width, quality.height)) * Math.max(1, adaptiveScale);
  const targetWidth = Math.max(1, Math.round(width / scale));
  const targetHeight = Math.max(1, Math.round(height / scale));
  return { ...cameraEncoding(targetWidth, targetHeight, fps), scaleResolutionDownBy: scale };
}

export function nextRelayAdaptation(previous, fps, targetFps) {
  if (!Number.isFinite(fps) || fps <= 0 || !Number.isFinite(targetFps) || targetFps <= 0) return previous;
  const low = fps < targetFps * 0.72;
  const high = fps >= targetFps * 0.94;
  const next = { scale: previous.scale, low: low ? previous.low + 1 : 0, high: high ? previous.high + 1 : 0 };
  if (next.low >= 2 && next.scale < 2.5) return { scale: Math.min(2.5, next.scale * 1.25), low: 0, high: 0 };
  if (next.high >= 8 && next.scale > 1) return { scale: Math.max(1, next.scale / 1.25), low: 0, high: 0 };
  return next;
}

export async function tuneLocalVideoSender(sender, quality, adaptiveScale = 1) {
  if (sender.track?.kind !== 'video') return;
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) return;
  const encoding = localRelayEncoding(sender.track.getSettings(), quality, adaptiveScale);
  parameters.encodings = parameters.encodings.map(item => ({ ...item, ...encoding }));
  parameters.degradationPreference = 'maintain-framerate';
  try { await sender.setParameters(parameters); }
  catch {
    try { delete parameters.degradationPreference; await sender.setParameters(parameters); } catch {}
  }
}

export function preferLocalVideoCodec(transceiver, capabilities) {
  if (!transceiver?.setCodecPreferences || !capabilities?.codecs?.length) return;
  const h264 = capabilities.codecs.filter(codec => codec.mimeType.toLowerCase() === 'video/h264' && /(?:^|;)\s*packetization-mode=1(?:;|$)/.test(codec.sdpFmtpLine || ''));
  if (!h264.length) return;
  try { transceiver.setCodecPreferences([...h264, ...capabilities.codecs.filter(codec => !h264.includes(codec))]); } catch {}
}
