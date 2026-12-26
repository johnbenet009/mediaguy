export type CameraFacing = 'environment' | 'user';
export type PhoneControl = {facing: CameraFacing; devices?: {id:string;label:string}[]; deviceId?: string; zoom: number; min: number; max: number; step: number; mode: 'native' | 'digital'; digitalZoom: number; busy: boolean; error: string};
export const DEFAULT_PHONE_CONTROL: PhoneControl;
export function clampZoom(value: number, min?: number, max?: number, step?: number): number;
export function normalizePhoneControl(value: unknown): PhoneControl | null;
export function describePhoneTrack(track: MediaStreamTrack, facing: CameraFacing): PhoneControl;
export function applyPhoneZoom(track: MediaStreamTrack, control: PhoneControl, requested: number): Promise<PhoneControl>;
export function cropForZoom(width: number, height: number, factor: number): {x: number; y: number; width: number; height: number};
