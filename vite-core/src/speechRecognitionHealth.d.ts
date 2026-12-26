export type SpeechHealth = 'receiving' | 'waiting' | 'stalled';

export const SPEECH_RESULT_STALE_MS: number;
export const ACTIVE_MIC_DB_THRESHOLD: number;
export const SPEECH_AUTO_RESTART_COOLDOWN_MS: number;

export function getSpeechHealth(inputDb: number, lastResultAt: number, now?: number): SpeechHealth;
export function shouldAutoRestartSpeech(health: SpeechHealth, lastRestartAt: number, now?: number): boolean;
