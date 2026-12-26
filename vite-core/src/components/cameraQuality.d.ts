export type Quality = {width:number;height:number;fps:number};
export function cameraEncoding(width:number,height:number,fps?:number): {maxBitrate:number;maxFramerate:number;scaleResolutionDownBy:number};
export function tuneVideoSender(sender:RTCRtpSender, quality:Quality): Promise<void>;
export function fitCameraFrame(width:number,height:number,maxEdge:number): {width:number;height:number};
