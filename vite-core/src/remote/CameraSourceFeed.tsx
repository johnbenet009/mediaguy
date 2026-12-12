import { useEffect, useRef, useState } from 'react';
import type { RemoteConnection } from './useRemoteState';

export type CameraFeedSource = {
  id: string;
  transformKey?: string;
  sourceType: 'remote' | 'device' | 'color';
  cameraId?: string;
  deviceId?: string;
  color?: string;
};

export function CameraSourceFeed({ conn, source }: { conn: RemoteConnection; source: CameraFeedSource }) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [frameSrc, setFrameSrc] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const candidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const { sendSignal, onSignal, clientId } = conn;
  const transform = conn.state.cameraMixer?.cameraTransforms?.[source.transformKey || source.id] || { rotation: 0, flipX: false, flipY: false };
  const transformStyle = { transform: `scaleX(${transform.flipX ? -1 : 1}) scaleY(${transform.flipY ? -1 : 1}) rotate(${transform.rotation}deg)` };

  useEffect(() => {
    if (source.sourceType !== 'device' || !source.deviceId || !navigator.mediaDevices?.getUserMedia) return;
    let active = true;
    let captured: MediaStream | null = null;
    void navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: source.deviceId } }, audio: false }).then(next => {
      if (!active) {
        next.getTracks().forEach(track => track.stop());
        return;
      }
      captured = next;
      setStream(next);
    }).catch(error => console.error('Could not open PiP device camera:', error));
    return () => {
      active = false;
      captured?.getTracks().forEach(track => track.stop());
      setStream(null);
    };
  }, [source.sourceType, source.deviceId]);

  useEffect(() => {
    const cameraId = source.cameraId;
    if (source.sourceType !== 'remote' || !cameraId || !clientId) return;
    let active = true;
    const peer = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    const received = new MediaStream();
    peer.ontrack = event => {
      if (!active) return;
      const next = event.streams[0] || received;
      if (!event.streams[0] && !next.getTracks().includes(event.track)) next.addTrack(event.track);
      setStream(next);
    };
    peer.onicecandidate = event => {
      if (event.candidate) sendSignal(cameraId, { type: 'candidate', candidate: event.candidate.toJSON() });
    };
    const unsubscribe = onSignal(async ({ from, payload }) => {
      if (from !== cameraId) return;
      if (payload.type === 'video-frame' && typeof payload.frame === 'string') {
        setFrameSrc(`data:image/jpeg;base64,${payload.frame}`);
        return;
      }
      if (payload.type === 'offer' && typeof payload.sdp === 'string') {
        await peer.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
        for (const candidate of candidatesRef.current) await peer.addIceCandidate(candidate).catch(() => undefined);
        candidatesRef.current = [];
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        sendSignal(cameraId, { type: 'answer', sdp: answer.sdp });
      } else if (payload.type === 'candidate' && payload.candidate) {
        const candidate = payload.candidate as RTCIceCandidateInit;
        if (peer.remoteDescription) await peer.addIceCandidate(candidate).catch(() => undefined);
        else candidatesRef.current.push(candidate);
      }
    });
    sendSignal(cameraId, { type: 'connect', role: 'program', clientId });
    return () => {
      active = false;
      unsubscribe();
      peer.close();
      setStream(null);
      setFrameSrc('');
    };
  }, [source.sourceType, source.cameraId, clientId, onSignal, sendSignal]);

  useEffect(() => {
    if (videoRef.current && videoRef.current.srcObject !== stream) videoRef.current.srcObject = stream;
  }, [stream]);

  if (source.sourceType === 'color') return <div className="absolute inset-0" style={{ backgroundColor: source.color || '#102A43' }} />;
  if (source.sourceType === 'remote' && frameSrc) return <img src={frameSrc} alt="PiP camera feed" style={transformStyle} className="absolute inset-0 h-full w-full object-cover" />;
  return stream ? <video ref={videoRef} autoPlay muted playsInline style={transformStyle} className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0 bg-black" />;
}
