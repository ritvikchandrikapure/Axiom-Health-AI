import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocketEvent } from '../context/RealtimeContext.jsx';
import { api, unwrap } from '../lib/api.js';
import { emitAck } from '../lib/realtime.js';

/**
 * Audio/video call over WebRTC, with Socket.IO as the signaling channel (the server only relays between the two people
 * on the appointment). Implements the "perfect negotiation" pattern so simultaneous offers, a refreshed page on either
 * side, ICE restarts and socket reconnects all recover on their own. Media itself flows peer-to-peer (never via our server).
 *
 * status: idle | starting | waiting | connecting | connected | reconnecting | failed
 */
export function useVideoCall({ socket, appointmentId, role, joined, enabled }) {
  const polite = role === 'patient'; // when both sides offer at once, the patient yields
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [hasCamera, setHasCamera] = useState(true);
  const [peerMedia, setPeerMedia] = useState({ audio: true, video: true });
  const [peerInCall, setPeerInCall] = useState(false);

  const pc = useRef(null);
  const local = useRef(null);
  const iceServers = useRef([]);
  const active = useRef(false);
  const peerIn = useRef(false);
  const pendingNegotiation = useRef(false);
  const makingOffer = useRef(false);
  const ignoreOffer = useRef(false);
  const queuedCandidates = useRef([]);

  const signal = useCallback((payload) => {
    socket?.emit('rtc:signal', { appointmentId, ...payload }, () => {});
  }, [socket, appointmentId]);

  const negotiate = useCallback(async () => {
    const conn = pc.current;
    if (!conn) return;
    try {
      makingOffer.current = true;
      pendingNegotiation.current = false;
      await conn.setLocalDescription();
      signal({ description: conn.localDescription });
    } catch (err) { console.error('negotiation failed', err); } finally { makingOffer.current = false; }
  }, [signal]);

  const buildPeer = useCallback(() => {
    pc.current?.close();
    const conn = new RTCPeerConnection({ iceServers: iceServers.current });
    pc.current = conn;
    makingOffer.current = false; ignoreOffer.current = false; queuedCandidates.current = [];
    const remote = new MediaStream();
    setRemoteStream(remote);
    conn.ontrack = ({ track }) => { remote.addTrack(track); setRemoteStream(new MediaStream(remote.getTracks())); };
    conn.onicecandidate = ({ candidate }) => { if (candidate) signal({ candidate: candidate.toJSON() }); };
    conn.onnegotiationneeded = () => { if (peerIn.current) negotiate(); else pendingNegotiation.current = true; };
    conn.onconnectionstatechange = () => {
      if (pc.current !== conn) return;
      const s = conn.connectionState;
      if (s === 'connected') setStatus('connected');
      else if (s === 'connecting') setStatus((v) => (v === 'connected' ? 'reconnecting' : 'connecting'));
      else if (s === 'disconnected') setStatus('reconnecting');
      else if (s === 'failed') { setStatus('reconnecting'); if (peerIn.current) conn.restartIce(); else setStatus('failed'); }
    };
    local.current?.getTracks().forEach((t) => conn.addTrack(t, local.current));
    return conn;
  }, [negotiate, signal]);

  const handleSignal = useCallback(async ({ description, candidate }) => {
    const conn = pc.current;
    if (!conn) return;
    try {
      if (description) {
        const collision = description.type === 'offer' && (makingOffer.current || conn.signalingState !== 'stable');
        ignoreOffer.current = !polite && collision;
        if (ignoreOffer.current) return;
        await conn.setRemoteDescription(description);
        for (const c of queuedCandidates.current.splice(0)) await conn.addIceCandidate(c).catch(() => {});
        if (description.type === 'offer') {
          await conn.setLocalDescription();
          signal({ description: conn.localDescription });
        }
      } else if (candidate) {
        if (!conn.remoteDescription) queuedCandidates.current.push(candidate);
        else await conn.addIceCandidate(candidate).catch((err) => { if (!ignoreOffer.current) console.warn('ice candidate rejected', err); });
      }
    } catch (err) { console.error('signal handling failed', err); }
  }, [polite, signal]);

  const stopAll = useCallback(() => {
    active.current = false;
    pc.current?.close(); pc.current = null;
    local.current?.getTracks().forEach((t) => t.stop()); local.current = null;
    peerIn.current = false;
    setLocalStream(null); setRemoteStream(null); setPeerInCall(false); setStatus('idle');
  }, []);

  useSocketEvent('rtc:signal', handleSignal);
  useSocketEvent('call:peer-joined', () => {
    peerIn.current = true; setPeerInCall(true); setStatus((s) => (s === 'waiting' ? 'connecting' : s));
    if (pendingNegotiation.current) negotiate();
  });
  useSocketEvent('call:peer-left', () => {
    peerIn.current = false; setPeerInCall(false);
    if (active.current) { buildPeer(); setStatus('waiting'); } // fresh connection when they come back
  });
  useSocketEvent('call:media-state', (m) => setPeerMedia({ audio: m.audio, video: m.video }));
  useSocketEvent('call:replaced', () => { stopAll(); setError('You joined this call from another tab or device, so it ended here.'); });

  const joinCall = useCallback(async () => {
    const res = await emitAck(socket, 'call:join', { appointmentId });
    peerIn.current = res.peerInCall; setPeerInCall(res.peerInCall);
    setStatus(res.peerInCall ? 'connecting' : 'waiting');
    if (res.peerInCall && pendingNegotiation.current) negotiate();
  }, [socket, appointmentId, negotiate]);

  /** Ask for camera + microphone (falls back to audio only), then join the call. */
  const start = useCallback(async () => {
    if (!enabled || !joined || active.current) return;
    setError(null); setStatus('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser or connection does not allow camera access. Use HTTPS (or localhost) and a current browser.');
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        setHasCamera(true);
      } catch (err) {
        if (['NotAllowedError', 'SecurityError'].includes(err.name)) throw err;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true }); // no camera: continue with audio only
        setHasCamera(false);
      }
      local.current = stream; setLocalStream(stream); setMicOn(true); setCamOn(stream.getVideoTracks().length > 0);
      active.current = true;
      // ICE servers (STUN, plus TURN when configured) come from the server through the authenticated REST endpoint.
      iceServers.current = unwrap(await api.get(`/consultations/${appointmentId}/rtc-config`)).iceServers;
      buildPeer();
      await joinCall();
    } catch (err) {
      stopAll();
      setError(err.name === 'NotAllowedError' ? 'Camera or microphone permission was denied. Allow access in your browser and try again.'
        : err.name === 'NotFoundError' ? 'No microphone or camera was found on this device.' : (err.message || 'Could not start the call'));
      setStatus('failed');
    }
  }, [enabled, joined, appointmentId, buildPeer, joinCall, stopAll]);

  const hangUp = useCallback(() => {
    socket?.emit('call:leave', { appointmentId }, () => {});
    stopAll();
  }, [socket, appointmentId, stopAll]);

  const toggleMic = useCallback(() => {
    const next = !micOn;
    local.current?.getAudioTracks().forEach((t) => { t.enabled = next; });
    setMicOn(next);
    socket?.emit('call:media-state', { appointmentId, audio: next, video: camOn }, () => {});
  }, [micOn, camOn, socket, appointmentId]);

  const toggleCam = useCallback(() => {
    const next = !camOn;
    local.current?.getVideoTracks().forEach((t) => { t.enabled = next; });
    setCamOn(next);
    socket?.emit('call:media-state', { appointmentId, audio: micOn, video: next }, () => {});
  }, [micOn, camOn, socket, appointmentId]);

  // After a dropped socket the server forgot our rooms: the room page re-joins (joined flips true) and we re-join the call.
  useEffect(() => {
    if (joined && active.current && pc.current) { buildPeer(); joinCall().catch(() => setStatus('failed')); }
  }, [joined]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (active.current) { socket?.emit('call:leave', { appointmentId }, () => {}); stopAll(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { status, error, localStream, remoteStream, micOn, camOn, hasCamera, peerMedia, peerInCall, start, hangUp, toggleMic, toggleCam };
}
