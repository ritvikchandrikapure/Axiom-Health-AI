import { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquarePlus, Send, X } from 'lucide-react';
import { api, getErrorMessage, unwrap, sharedGet } from '../../lib/api.js';
import { Button } from '../ui/Button.jsx';

export function FloatingHealthAssistant() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef(null);
  const messagesPanel = useRef(null);

  useEffect(() => {
    let active = true;
    sharedGet('/ai/status')
      .then((response) => { if (active) setStatus(unwrap(response)); })
      .catch((err) => { if (active) setError(getErrorMessage(err)); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open && messagesPanel.current) messagesPanel.current.scrollTo({ top: messagesPanel.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  const send = async (event) => {
    event.preventDefault();
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    const pendingId = `local-${Date.now()}`;
    setMessages((items) => [...items, { id: pendingId, role: 'user', content: text }]);
    try {
      const response = unwrap(await api.post('/ai/chat', {
        ...(conversationId && { conversationId }),
        message: text,
      }, { timeout: 120000 }));
      setConversationId(response.conversationId);
      setMessages((items) => [...items, {
        id: `reply-${Date.now()}`,
        role: 'assistant',
        content: response.reply.content,
        flags: response.reply.flags,
      }]);
    } catch (err) {
      setError(getErrorMessage(err));
      setMessage(text);
      setMessages((items) => items.filter((item) => item.id !== pendingId));
    } finally {
      setBusy(false);
    }
  };

  const startNewConversation = () => {
    setConversationId(null);
    setMessages([]);
    setMessage('');
    setError('');
    input.current?.focus();
  };

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="Health assistant chat"
          className="fixed bottom-20 right-3 z-50 flex h-[min(36rem,calc(100dvh-7rem))] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop sm:right-5 lg:bottom-24"
        >
          <header className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-brand"><Bot className="h-5 w-5" aria-hidden /></span>
              <div>
                <h2 className="text-sm font-semibold">Health assistant</h2>
                <p className="text-xs text-ink-muted">{busy ? 'Waiting for a response…' : 'Ask a health question'}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" aria-label="Start a new conversation" title="New conversation" disabled={busy} onClick={startNewConversation} className="rounded-full p-2 text-ink-muted hover:bg-surface-2 hover:text-brand disabled:opacity-50"><MessageSquarePlus className="h-4 w-4" aria-hidden /></button>
              <button type="button" aria-label="Close health assistant" onClick={() => setOpen(false)} className="rounded-full p-2 text-ink-muted hover:bg-surface-2 hover:text-ink"><X className="h-4 w-4" aria-hidden /></button>
            </div>
          </header>

          <div ref={messagesPanel} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {error && <p role="alert" className="rounded-lg bg-danger-fill/10 p-3 text-sm text-danger">{error}</p>}
            {status && !status.enabled && <p role="status" className="rounded-lg bg-surface-2 p-3 text-sm text-ink-muted">AI chat is not enabled for this organization. Contact your organization administrator.</p>}
            {!messages.length && <div className="rounded-2xl bg-surface-2 px-4 py-3 text-sm text-ink">Hello! What would you like to ask?</div>}
            {messages.map((item) => (
              <div key={item.id} className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${item.role === 'user' ? 'ml-auto bg-brand-fill text-white' : 'bg-surface-2 text-ink'}`}>
                {item.flags?.emergency && <p className="mb-1 font-semibold text-danger">Emergency guidance · <a href="tel:112" className="underline">Call 112</a></p>}
                <p className="whitespace-pre-wrap">{item.content}</p>
              </div>
            ))}
          </div>

          <form onSubmit={send} className="flex shrink-0 items-end gap-2 border-t border-line p-3">
            <textarea
              ref={input}
              aria-label="Message"
              rows={2}
              maxLength={4000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder="Type your question…"
              className="input-base min-h-11 min-w-0 flex-1 resize-none"
            />
            <Button type="submit" size="sm" icon={Send} aria-label="Send message" disabled={!message.trim() || busy}>Send</Button>
          </form>
        </section>
      )}

      <button
        type="button"
        aria-label={open ? 'Close health assistant' : 'Open health assistant'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-[4.75rem] right-3 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-brand-fill text-white shadow-brand transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:right-5 lg:bottom-6"
      >
        {open ? <X className="h-6 w-6" aria-hidden /> : <Bot className="h-7 w-7" aria-hidden />}
      </button>
    </>
  );
}
