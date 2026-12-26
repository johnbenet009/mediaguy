export type DisplayOutputKind = 'timer' | 'bible' | 'song' | 'video' | 'blank';
export type DisplayOutputStatus = 'opening' | 'live' | 'error' | 'closed';

export interface DisplayOutputEntry {
  kind: DisplayOutputKind;
  status: DisplayOutputStatus;
  displayId: number;
  label?: string;
  message?: string | null;
  ownerId?: string;
}

export interface DisplayOutputState {
  revision: number;
  outputs: Record<string, DisplayOutputEntry>;
  lastError: string | null;
  updatedAt: number;
}

export type DisplayOutputPatch = Partial<Omit<DisplayOutputEntry, 'displayId'>> & {
  displayId?: number;
};

export function applyDisplayOutput(
  state: DisplayOutputState | null | undefined,
  displayId: number | string,
  patch?: DisplayOutputPatch,
  now?: number,
): DisplayOutputState;

export function removeDisplayOutput(
  state: DisplayOutputState | null | undefined,
  displayId: number | string,
  now?: number,
): DisplayOutputState;
