export function backUpCorruptValue(
  key: string,
  raw: unknown,
  now?: number,
): boolean;

export function parseStoredValue<T>(
  key: string,
  raw: unknown,
  fallback: T,
  now?: number,
): T;
