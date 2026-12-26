export const SPEECH_RESULT_STALE_MS = 15000;
export const ACTIVE_MIC_DB_THRESHOLD = -42;
export const SPEECH_AUTO_RESTART_COOLDOWN_MS = 60000;

export function getSpeechHealth(inputDb, lastResultAt, now = Date.now()) {
  if (now - lastResultAt < SPEECH_RESULT_STALE_MS) return 'receiving';
  return inputDb >= ACTIVE_MIC_DB_THRESHOLD ? 'stalled' : 'waiting';
}

export function shouldAutoRestartSpeech(health, lastRestartAt, now = Date.now()) {
  return health === 'stalled' &&
    (lastRestartAt === 0 || now - lastRestartAt >= SPEECH_AUTO_RESTART_COOLDOWN_MS);
}
