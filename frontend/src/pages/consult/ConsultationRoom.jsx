import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, FileText, Lock, PhoneOff, UserRound, Wifi, WifiOff } from 'lucide-react';
import { ChatPanel } from '../../components/consult/ChatPanel.jsx';
import { ModeBadge, PaymentBadge } from '../../components/consult/ConsultBadges.jsx';
import { VideoPanel } from '../../components/consult/VideoPanel.jsx';
import { Button, Card, ConfirmDialog, ErrorState, InlineAlert, Skeleton } from '../../components/ui/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useRealtime, useSocketEvent } from '../../context/RealtimeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useVideoCall } from '../../hooks/useVideoCall.js';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { MODE_LABEL, formatMoney } from '../../lib/consult.js';
import { emitAck } from '../../lib/realtime.js';
import { formatDayTz, formatTime } from '../../lib/format.js';

/** One screen for both people: video (when booked as video) + chat + shared reports. Doctor and patient see the same room. */
export default function ConsultationRoom() {
  const { appointmentId } = useParams();
  const { identity } = useAuth();
  const toast = useToast();
  const { socket, connected } = useRealtime();
  const tz = identity.activeOrganization.timezone;
  const me = identity.user.id;
  const { data: room, loading, error, refetch } = useAsync(async () => unwrap(await api.get(`/consultations/${appointmentId}`)), [appointmentId]);
  const [joined, setJoined] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [joinError, setJoinError] = useState(null);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const canJoin = !!room?.state.canJoin;
  const isDoctor = room?.role === 'doctor';
  const peerName = room ? (isDoctor ? room.patient.name : room.doctor.name) : '';
  const base = isDoctor ? '/doctor' : '/patient';

  // (Re)join the room whenever the socket is connected and the consultation is open. Reconnects re-join automatically.
  useEffect(() => {
    if (!socket || !connected || !canJoin) { setJoined(false); return undefined; }
    let live = true;
    emitAck(socket, 'consult:join', { appointmentId })
      .then((res) => { if (live) { setJoined(true); setPeerOnline(res.peerOnline); setJoinError(null); } })
      .catch((err) => { if (live) { setJoined(false); setJoinError(err.message); } });
    return () => { live = false; };
  }, [socket, connected, canJoin, appointmentId]);
  useEffect(() => () => { socket?.emit('consult:leave', { appointmentId }, () => {}); }, [socket, appointmentId]);

  useSocketEvent('presence', (p) => { if (p.userId !== me) setPeerOnline(p.online); });
  useSocketEvent('consult:ended', (e) => { if (e.appointmentId === appointmentId) { refetch(); toast.info?.('The consultation has ended'); } });
  useSocketEvent('consult:update', (e) => { if (e.appointmentId === appointmentId && e.kind !== 'message') refetch(); });

  // The room opens by itself: re-check at the moment it is due to open.
  const opensAt = room?.state.blocked === 'TOO_EARLY' ? room.state.opensAt : null;
  useEffect(() => {
    if (!opensAt) return undefined;
    const t = setTimeout(refetch, Math.min(2_147_000_000, Math.max(1000, new Date(opensAt) - Date.now() + 500)));
    return () => clearTimeout(t);
  }, [opensAt, refetch]);

  const call = useVideoCall({ socket, appointmentId, role: room?.role, joined, enabled: canJoin && room?.mode === 'video' });
  useEffect(() => { if (!canJoin && call.status !== 'idle') call.hangUp(); }, [canJoin]); // eslint-disable-line react-hooks/exhaustive-deps

  const endConsultation = useCallback(async () => {
    setEnding(true);
    try { call.hangUp(); await api.post(`/consultations/${appointmentId}/end`, {}); setConfirmEnd(false); toast.success('Consultation completed'); refetch(); }
    catch (err) { toast.error(getErrorMessage(err)); } finally { setEnding(false); }
  }, [appointmentId, call, refetch, toast]);

  if (loading) return <Skeleton className="h-[70vh]" />;
  if (error || !room) return <ErrorState title="Consultation not found" message={error ?? 'This consultation does not exist or you do not have access to it.'} onRetry={refetch} />;

  const st = room.state;
  const video = room.mode === 'video';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link to={`${base}/consultations`} className="mb-1 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-brand"><ArrowLeft className="h-4 w-4" />All consultations</Link>
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold sm:text-2xl">{MODE_LABEL[room.mode]} with {peerName}<ModeBadge mode={room.mode} /></h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4" />{formatDayTz(room.start, tz)}, {formatTime(room.start, tz)} to {formatTime(room.end, tz)}</span>
            <PaymentBadge status={room.paymentStatus} />
            {room.amount != null && room.paymentStatus === 'paid' && <span>{formatMoney(room.amount)} · {room.receiptNumber}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 text-xs ${connected ? 'text-success' : 'text-danger'}`} role="status">{connected ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}{connected ? (joined ? (peerOnline ? `${peerName} is here` : `Waiting for ${peerName}`) : 'Connected') : 'Reconnecting…'}</span>
          {isDoctor && canJoin && <Button variant="danger" size="sm" icon={PhoneOff} onClick={() => setConfirmEnd(true)}>End consultation</Button>}
        </div>
      </div>

      {!canJoin && (
        <InlineAlert tone={st.blocked === 'COMPLETED' ? 'info' : 'warning'}>
          <span className="font-medium">{st.message}.</span>{' '}
          {st.blocked === 'TOO_EARLY' && st.opensAt && <>The room opens at {formatTime(st.opensAt, tz)} on {formatDayTz(st.opensAt, tz)}. This page updates automatically.</>}
          {st.blocked === 'PAYMENT_REQUIRED' && <Link className="font-medium underline" to="/patient/appointments">Go to appointments to pay</Link>}
          {st.blocked === 'DECLINED' && room.declineReason && <> Reason: {room.declineReason}</>}
          {st.readOnly && ['COMPLETED', 'WINDOW_CLOSED'].includes(st.blocked) && <> The transcript is below.</>}
        </InlineAlert>
      )}
      {joinError && canJoin && <InlineAlert>{joinError}</InlineAlert>}

      <div className={video ? 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]' : 'mx-auto grid max-w-3xl gap-4'}>
        {video && <VideoPanel call={call} peerName={peerName} canStart={canJoin && joined} blockedMessage={canJoin ? 'Connecting to the consultation room…' : st.message} />}
        <Card className="flex h-[70vh] min-h-[420px] flex-col overflow-hidden lg:h-auto lg:min-h-[480px]">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-sm font-medium"><span>Chat &amp; reports</span><span className="flex items-center gap-1 text-xs font-normal text-ink-muted"><Lock className="h-3 w-3" />Private</span></div>
          <ChatPanel appointmentId={appointmentId} socket={socket} joined={joined} myUserId={me} writable={canJoin} peerName={peerName} className="flex-1" />
        </Card>
      </div>

      {isDoctor && (
        <Card className="p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3"><UserRound className="h-5 w-5 text-ink-muted" /><div><p className="font-medium">{room.patient.name}</p><p className="text-ink-muted">MRN {room.patient.mrn}{room.reason ? ` · ${room.reason}` : ''}</p></div></div>
            <Link to={`/doctor/patients/${room.patient.id}?appointment=${room.id}`}><Button variant="secondary" size="sm" icon={FileText}>Open patient chart</Button></Link>
          </div>
        </Card>
      )}
      <ConfirmDialog open={confirmEnd} onClose={() => setConfirmEnd(false)} onConfirm={endConsultation} loading={ending} title="End this consultation?" confirmLabel="End consultation" tone="danger"
        message="The appointment will be marked completed and the chat becomes a read-only transcript. You can still write the visit note in the patient chart." />
    </div>
  );
}
