import { useCallback, useEffect, useRef, useState } from 'react';

import { useHass } from '@/ha/HomeAssistantProvider';
import { audioSession, getMicrophone, RTCPeerConnection, type MediaStream } from './rtc';

type Phase = 'idle' | 'connecting' | 'talking' | 'error';
type OfferEvent =
  | { type: 'session'; session_id: string }
  | { type: 'answer'; answer: string }
  | { type: 'candidate'; candidate: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null } }
  | { type: 'error'; code: string; message: string };

/** Readable reason for a failed talk session. */
export function talkError(message: string): string {
  if (/permission|NotAllowed/i.test(message)) return 'Glass House needs microphone access to talk.';
  if (/webrtc|not supported|stream/i.test(message))
    return `Home Assistant couldn't start two-way audio: ${message}. Turn on “Two-way audio” in Settings → System → Labs and set the Reolink integration's Protocol to RTSP.`;
  return message;
}

/**
 * Talk through a camera: a WebRTC session with Home Assistant (as its own live view uses)
 * carrying this device's microphone to the camera's speaker and the camera's video and
 * sound back. Needs Home Assistant's "Two-way audio" Labs feature and the Reolink
 * integration on RTSP.
 */
export function useTalk(entityId: string) {
  const { sendMessage, subscribeMessage } = useHass();
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const session = useRef<{ pc: InstanceType<typeof RTCPeerConnection>; mic: MediaStream; unsub?: () => void } | null>(null);

  const stop = useCallback(() => {
    const s = session.current;
    session.current = null;
    if (s) {
      s.unsub?.();
      s.mic.getTracks().forEach((t) => t.stop());
      s.pc.close();
      audioSession(false);
    }
    setRemote(null);
    setPhase('idle');
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    setPhase('connecting');
    setError(null);
    setMicOn(true);
    try {
      const mic = await getMicrophone();
      const config = await sendMessage<{ configuration?: { iceServers?: { urls: string | string[]; username?: string; credential?: string }[] } }>({ type: 'camera/webrtc/get_client_config', entity_id: entityId }).catch(() => ({ configuration: undefined }));
      const pc = new RTCPeerConnection({ iceServers: config.configuration?.iceServers ?? [] });
      session.current = { pc, mic };
      audioSession(true);
      mic.getAudioTracks().forEach((t) => pc.addTransceiver(t, { direction: 'sendrecv', streams: [mic] }));
      pc.addTransceiver('video', { direction: 'recvonly' });
      const pcAny = pc as unknown as { addEventListener: (ev: string, fn: (e: never) => void) => void };
      pcAny.addEventListener('track', (e: { streams?: MediaStream[] }) => {
        if (e.streams?.[0]) setRemote(e.streams[0]);
      });

      let sessionId: string | null = null;
      const early: RTCIceCandidateInit[] = [];
      const sendCandidate = (c: RTCIceCandidateInit) =>
        sendMessage({ type: 'camera/webrtc/candidate', entity_id: entityId, session_id: sessionId, candidate: { candidate: c.candidate, sdpMid: c.sdpMid ?? null, sdpMLineIndex: c.sdpMLineIndex ?? null } }).catch(() => {});
      pcAny.addEventListener('icecandidate', (e: { candidate?: RTCIceCandidateInit | null }) => {
        if (!e.candidate?.candidate) return;
        if (sessionId) sendCandidate(e.candidate);
        else early.push(e.candidate);
      });
      pcAny.addEventListener('connectionstatechange', () => {
        const st = (pc as unknown as { connectionState: string }).connectionState;
        if (st === 'connected') setPhase('talking');
        if (st === 'failed') {
          setError('The connection to the camera dropped.');
          stop();
        }
      });

      const offer = await pc.createOffer({});
      await pc.setLocalDescription(offer);
      const unsub = await subscribeMessage<OfferEvent>(
        (ev) => {
          if (ev.type === 'session') {
            sessionId = ev.session_id;
            early.splice(0).forEach(sendCandidate);
          } else if (ev.type === 'answer') {
            pc.setRemoteDescription({ type: 'answer', sdp: ev.answer } as never).catch((e: unknown) => setError(talkError(String(e))));
          } else if (ev.type === 'candidate') {
            pc.addIceCandidate(ev.candidate as never).catch(() => {});
          } else if (ev.type === 'error') {
            setError(talkError(ev.message));
            stop();
          }
        },
        { type: 'camera/webrtc/offer', entity_id: entityId, offer: offer.sdp },
      );
      if (session.current) session.current.unsub = unsub;
      else unsub();
    } catch (e) {
      setError(talkError(e instanceof Error ? e.message : String(e)));
      stop();
      setPhase('error');
    }
  }, [entityId, sendMessage, subscribeMessage, stop]);

  const toggleMic = () => {
    const next = !micOn;
    session.current?.mic.getAudioTracks().forEach((t) => (t.enabled = next));
    setMicOn(next);
  };

  // a different camera, or leaving the view, ends the session
  useEffect(() => stop, [entityId, stop]);

  return { phase, error, remote, micOn, start, stop, toggleMic, active: phase === 'connecting' || phase === 'talking' };
}
