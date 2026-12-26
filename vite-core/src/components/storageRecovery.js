export const backUpCorruptValue = (key, raw, now = Date.now()) => {
  try {
    const storage = globalThis?.localStorage;
    if (!storage || typeof storage.setItem !== 'function') return false;
    const backupKey = `mediaguy.corrupt.${key}.${now}`;
    const value = typeof raw === 'string' ? raw : String(raw ?? '');
    storage.setItem(backupKey, value);
    return true;
  } catch {
    return false;
  }
};

export const parseStoredValue = (key, raw, fallback, now = Date.now()) => {
  try {
    if (raw === null || raw === undefined) return fallback;
    if (typeof raw !== 'string') {
      backUpCorruptValue(key, raw, now);
      return fallback;
    }
    return JSON.parse(raw);
  } catch {
    try {
      backUpCorruptValue(key, raw, now);
    } catch {
      // never throw
    }
    return fallback;
  }
};
