export type Quality = {width:number;height:number;fps:number};
export function cameraEncoding(width:number,height:number,fps?:number): {maxBitrate:number;maxFramerate:number;scaleResolutionDownBy:number};
export function tuneVideoSender(sender:RTCRtpSender, quality:Quality): Promise<void>;
export function fitCameraFrame(width:number,height:number,maxEdge:number): {width:number;height:number};
export function localRelayEncoding(settings: MediaTrackSettings, quality: Quality, adaptiveScale?: number): {maxBitrate:number;maxFramerate:number;scaleResolutionDownBy:number};
export function nextRelayAdaptation(previous:{scale:number;low:number;high:number},fps:number,targetFps:number): {scale:number;low:number;high:number};
export function tuneLocalVideoSender(sender:RTCRtpSender, quality:Quality, adaptiveScale?:number): Promise<void>;
export function preferLocalVideoCodec(transceiver:RTCRtpTransceiver, capabilities:RTCRtpCapabilities | null): void;
