import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';
import { Button, InlineAlert } from '../ui/index.js';
import { mmss } from '../../lib/consult.js';
import { cn } from '../../lib/cn.js';

function Stream({ stream, muted, className, mirror }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} className={cn('bg-black object-cover', mirror && '-scale-x-100', className)} />;
}

const STATUS_TEXT = {
  starting: 'Starting camera…', waiting: 'Waiting for the other person to join…', connecting: 'Connecting…',
  reconnecting: 'Connection interrupted. Reconnecting…', failed: 'Could not connect',
};

export function VideoPanel({ call, peerName, canStart, blockedMessage }) {
  const { status, error, localStream, remoteStream, micOn, camOn, hasCamera, peerMedia, start, hangUp, toggleMic, toggleCam } = call;
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (status !== 'connected') return undefined;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [status]);
  useEffect(() => { if (status === 'idle') setSecs(0); }, [status]);
  const inCall = status !== 'idle' && status !== 'failed';
  const remoteHasVideo = remoteStream?.getVideoTracks().length > 0 && peerMedia.video;

  if (!inCall) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-2xl bg-slate-900 p-6 text-center text-white">
        <Video className="h-10 w-10 opacity-80" aria-hidden />
        <p className="text-lg font-semibold">Video consultation</p>
        {error && <InlineAlert className="max-w-md text-left">{error}</InlineAlert>}
        {status === 'failed' && !error && <p className="text-sm text-slate-300">{STATUS_TEXT.failed}</p>}
        {canStart ? <Button onClick={start} icon={Video} size="lg">Join video call</Button>
          : <p className="max-w-sm text-sm text-slate-300">{blockedMessage ?? 'The call is not available right now.'}</p>}
        {canStart && <p className="max-w-sm text-xs text-slate-400">Your browser will ask for camera and microphone access. Audio and video go directly between you and {peerName}.</p>}
      </div>
    );
  }
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-900">
      {remoteHasVideo && status === 'connected' ? <Stream stream={remoteStream} className="h-full w-full" />
        : <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-white/10 text-2xl font-semibold">{peerName?.replace(/^Dr\.\s*/, '').charAt(0)}</div>
          <p className="text-sm text-slate-200">{status === 'connected' ? (peerMedia.video ? 'No video from the other side' : `${peerName} turned the camera off`) : STATUS_TEXT[status]}</p>
        </div>}
      {/* audio must play even when there is no remote video */}
      {remoteStream && !remoteHasVideo && <Stream stream={remoteStream} className="hidden" />}
      <div className="absolute left-3 top-3 flex items-center gap-2 text-xs text-white">
        <span className={cn('rounded-full px-2.5 py-1 font-medium', status === 'connected' ? 'bg-success/90' : 'bg-warning/90 text-black')}>{status === 'connected' ? `Live · ${mmss(secs)}` : STATUS_TEXT[status] ?? status}</span>
        {!peerMedia.audio && status === 'connected' && <span className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1"><MicOff className="h-3 w-3" />{peerName} is muted</span>}
      </div>
      <div className="absolute bottom-20 right-3 h-24 w-36 overflow-hidden rounded-xl border-2 border-white/40 shadow-lg sm:h-28 sm:w-44">
        {camOn && hasCamera ? <Stream stream={localStream} muted mirror className="h-full w-full" /> : <div className="flex h-full w-full items-center justify-center bg-slate-800 text-xs text-white">Camera off</div>}
      </div>
      <div className="absolute inset-x-0 bottom-3 flex justify-center gap-3">
        <button type="button" onClick={toggleMic} aria-pressed={!micOn} aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'} className={cn('flex h-12 w-12 items-center justify-center rounded-full text-white', micOn ? 'bg-white/20 hover:bg-white/30' : 'bg-danger')}>{micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}</button>
        <button type="button" onClick={toggleCam} disabled={!hasCamera} aria-pressed={!camOn} aria-label={camOn ? 'Turn camera off' : 'Turn camera on'} className={cn('flex h-12 w-12 items-center justify-center rounded-full text-white disabled:opacity-40', camOn ? 'bg-white/20 hover:bg-white/30' : 'bg-danger')}>{camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}</button>
        <button type="button" onClick={hangUp} aria-label="Leave call" className="flex h-12 w-12 items-center justify-center rounded-full bg-danger text-white hover:opacity-90"><PhoneOff className="h-5 w-5" /></button>
      </div>
    </div>
  );
}
