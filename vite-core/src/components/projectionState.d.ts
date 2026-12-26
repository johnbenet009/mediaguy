interface ProjectionContent {
  verses: unknown[];
  songTitle?: string;
  songText?: string;
  referenceOnly?: boolean;
  description?: string;
}

export const PROJECTION_CLEAR_SIGNAL_KEY: string;

export function hasProjectionContent(projection: Partial<ProjectionContent> | null): boolean;

export function clearProjectionContent<T extends ProjectionContent>(projection: T): T;
