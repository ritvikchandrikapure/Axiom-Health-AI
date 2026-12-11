import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Paperclip, Send } from 'lucide-react';
import { Button, InlineAlert } from '../ui/index.js';
import { useSocketEvent } from '../../context/RealtimeContext.jsx';
import { api, getErrorMessage, unwrap } from '../../lib/api.js';
import { fileSize, readAsBase64 } from '../../lib/consult.js';
import { emitAck } from '../../lib/realtime.js';
import { cn } from '../../lib/cn.js';

const MAX_FILE = 5 * 1024 * 1024;
const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
const clientId = () => `c-${(crypto.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, '').slice(0, 30)}`;
const time = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/**
 * Real-time chat for one consultation. History comes from REST (so it survives reloads); live messages and typing
 * indicators travel over Socket.IO. `writable` is false once the consultation is over: the panel becomes a transcript.
 */
export function ChatPanel({ appointmentId, socket, joined, myUserId, writable, peerName, className }) {
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [typing, setTyping] = useState(false);
  const [uploading, setUploading] = useState(false);
  const endRef = useRef(null);
  const fileRef = useRef(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef(null);

  const merge = useCallback((incoming) => setMessages((prev) => {
    const byId = new Map(prev.map((m) => [m.id, m]));
    incoming.forEach((m) => byId.set(m.id, m));
    return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1)); // ObjectIds sort chronologically
  }), []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    api.get(`/consultations/${appointmentId}/messages`, { params: { limit: 50 } })
      .then((res) => { if (live) { merge(res.data.data); setHasMore(!!res.data.meta?.hasMore); } })
      .catch((err) => live && setError(getErrorMessage(err)))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [appointmentId, merge]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length, typing]);

  useSocketEvent('chat:message', (m) => merge([m]));
  useSocketEvent('chat:typing', (t) => {
    if (t.userId === myUserId) return;
    setTyping(!!t.typing);
    clearTimeout(typingTimer.current);
    if (t.typing) typingTimer.current = setTimeout(() => setTyping(false), 3500);
  });

  const loadEarlier = async () => {
    setLoadingMore(true);
    try {
      const res = await api.get(`/consultations/${appointmentId}/messages`, { params: { before: messages[0]?.id, limit: 50 } });
      merge(res.data.data); setHasMore(!!res.data.meta?.hasMore);
    } catch (err) { setError(getErrorMessage(err)); } finally { setLoadingMore(false); }
  };

  const send = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true); setError(null);
    try {
      const res = await emitAck(socket, 'chat:send', { appointmentId, text: body, clientId: clientId() });
      merge([res.message]); setText('');
    } catch (err) { setError(err.message ?? 'Message not sent'); } finally { setSending(false); }
  };

  const onType = (v) => {
    setText(v);
    if (socket?.connected && joined && Date.now() - lastTyping.current > 2000) {
      lastTyping.current = Date.now();
      socket.emit('chat:typing', { appointmentId, typing: true }, () => {});
    }
  };

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE) return setError('Files can be up to 5 MB. Please choose a smaller PDF or image.');
    setUploading(true); setError(null);
    try {
      const res = await api.post(`/consultations/${appointmentId}/attachments`, { fileName: file.name, contentBase64: await readAsBase64(file) }, { timeout: 60000 });
      merge([unwrap(res)]);
    } catch (err) { setError(getErrorMessage(err, 'Could not share the file')); } finally { setUploading(false); }
  };

  const download = async (m) => {
    try {
      const res = await api.get(`/consultations/${appointmentId}/attachments/${m.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: m.file.name });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) { setError(getErrorMessage(err, 'Could not download the file')); }
  };

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3" aria-live="polite" aria-label="Chat messages">
        {loading && <p className="py-6 text-center text-sm text-ink-muted"><Loader2 className="mr-1 inline h-4 w-4 animate-spin" />Loading messages…</p>}
        {hasMore && <div className="text-center"><Button variant="ghost" size="sm" onClick={loadEarlier} loading={loadingMore}>Load earlier messages</Button></div>}
        {!loading && !messages.length && <p className="py-8 text-center text-sm text-ink-muted">{writable ? `Say hello to ${peerName}. Messages are private to the two of you.` : 'There are no messages in this consultation.'}</p>}
        {messages.map((m) => {
          if (m.kind === 'system') return <p key={m.id} className="mx-auto max-w-[90%] rounded-full bg-surface-2 px-3 py-1 text-center text-xs text-ink-muted">{m.body}</p>;
          const mine = m.senderUserId === myUserId;
          return (
            <div key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
              <div className={cn('max-w-[85%] rounded-2xl px-3.5 py-2 text-sm shadow-sm', mine ? 'rounded-br-md bg-brand-fill text-brand-contrast' : 'rounded-bl-md border border-line bg-surface')}>
                {m.kind === 'file' && (
                  <button type="button" onClick={() => download(m)} className={cn('mb-1 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left', mine ? 'border-white/30 hover:bg-white/10' : 'border-line hover:bg-brand-50')}>
                    <FileText className="h-5 w-5 shrink-0" aria-hidden />
                    <span className="min-w-0"><span className="block truncate font-medium">{m.file.name}</span><span className="text-xs opacity-80">{fileSize(m.file.size)} · tap to download</span></span>
                  </button>
                )}
                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                <p className={cn('mt-0.5 text-right text-[10px]', mine ? 'text-white/70' : 'text-ink-faint')}>{time(m.createdAt)}</p>
              </div>
            </div>
          );
        })}
        {typing && <p className="text-xs italic text-ink-muted">{peerName} is typing…</p>}
        <div ref={endRef} />
      </div>
      {error && <div className="px-3 pb-2"><InlineAlert>{error}</InlineAlert></div>}
      {writable ? (
        <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
          <input ref={fileRef} type="file" accept={ACCEPT} className="hidden" onChange={pickFile} />
          <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()} loading={uploading} aria-label="Share a medical report" title="Share a report (PDF or image, up to 5 MB)"><Paperclip className="h-4 w-4" /></Button>
          <textarea value={text} onChange={(e) => onType(e.target.value)} rows={1} maxLength={4000} placeholder="Type a message" aria-label="Message"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }} className="input-base max-h-28 min-h-[2.5rem] flex-1 resize-none" />
          <Button type="submit" size="sm" loading={sending} disabled={!text.trim() || !joined} aria-label="Send message"><Send className="h-4 w-4" /></Button>
        </form>
      ) : <p className="border-t border-line p-3 text-center text-xs text-ink-muted">This chat is read-only.</p>}
    </div>
  );
}
