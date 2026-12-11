import WorkflowAgent from './WorkflowAgent.jsx';
import { useEffect, useRef, useState } from 'react';
import { HealthGuide } from './HealthGuide.jsx';
import { Link } from 'react-router-dom';
import { Activity, Bot, FileText, MessageSquare, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, EmptyState, ErrorState, InlineAlert, PageHeader, Select, Skeleton, StatCard, Textarea } from '../../components/ui/index.js';
import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../context/ToastContext.jsx';
import { api, getErrorMessage, unwrap, sharedGet } from '../../lib/api.js';

const number = (value) => new Intl.NumberFormat().format(value ?? 0);
const dateTime = (value) => value ? new Date(value).toLocaleString() : '—';

export function AssistantPage({ persona }) {
  const patient = persona === 'patient';
  const { data: status, error: statusError, refetch: reloadStatus } = useAsync(async () => unwrap(await sharedGet('/ai/status')));
  const { data: conversations, loading: conversationsLoading, error: conversationsError, refetch: reloadConversations } = useAsync(async () => unwrap(await api.get('/ai/conversations')));
  const pendingConversationId = useRef(null);
  const messageInput = useRef(null);
  const messagesPanel = useRef(null);
  const [selectedId, setSelectedId] = useState(null);
  const [newConversation, setNewConversation] = useState(false);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState('');
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (pendingConversationId.current && conversations?.some((item) => item.id === pendingConversationId.current)) {
      setSelectedId(pendingConversationId.current);
      pendingConversationId.current = null;
      setNewConversation(false);
      return;
    }
    if (!selectedId && !newConversation && conversations?.length) setSelectedId(conversations[0].id);
    if (selectedId && conversations && !conversations.some((item) => item.id === selectedId)) {
      setSelectedId(null);
      setMessages([]);
    }
  }, [conversations, selectedId, newConversation]);

  useEffect(() => {
    const panel = messagesPanel.current;
    if (panel) panel.scrollTo({ top: panel.scrollHeight, behavior: 'smooth' });
  }, [messages, loadingMessages]);

  useEffect(() => {
    let active = true;
    if (!selectedId) {
      setMessages([]);
      return () => { active = false; };
    }
    setLoadingMessages(true);
    api.get(`/ai/conversations/${selectedId}/messages`)
      .then((response) => { if (active) setMessages(unwrap(response)); })
      .catch((err) => { if (active) setError(getErrorMessage(err)); })
      .finally(() => { if (active) setLoadingMessages(false); });
    return () => { active = false; };
  }, [selectedId]);

  const send = async (event) => {
    event.preventDefault();
    const text = message.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setMessage('');
    const pendingId = `local-${Date.now()}`;
    setMessages((items) => [...items, { id: pendingId, role: 'user', content: text }]);
    try {
      const response = unwrap(await api.post('/ai/chat', { ...(selectedId && { conversationId: selectedId }), message: text }, { timeout: 120000 }));
      if (selectedId) setSelectedId(response.conversationId);
      else {
        pendingConversationId.current = response.conversationId;
        setNewConversation(true);
      }
      setMessages((items) => [...items, { id: `reply-${Date.now()}`, role: 'assistant', content: response.reply.content, flags: response.reply.flags }]);
      reloadConversations();
    } catch (err) {
      setError(getErrorMessage(err));
      setMessage(text);
      setMessages((items) => items.filter((item) => item.id !== pendingId));
    } finally {
      setBusy(false);
    }
  };

  const removeConversation = async (id) => {
    try {
      await api.delete(`/ai/conversations/${id}`);
      if (id === selectedId) { setSelectedId(null); setNewConversation(true); setMessages([]); }
      reloadConversations();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      <PageHeader title={patient ? 'Health assistant' : 'Doctor AI assistant'}
        description={patient ? 'Ask general health questions and prepare questions for your care team.' : 'A private clinical reference chat. Verify suggestions against current clinical guidance.'}
        actions={<Button variant="secondary" icon={MessageSquare} disabled={busy} onClick={() => { pendingConversationId.current = null; setSelectedId(null); setNewConversation(true); setMessages([]); setMessage(''); setError(null); messageInput.current?.focus(); }}>New conversation</Button>} />
      {statusError && <InlineAlert className="mb-4">{statusError} <button type="button" className="ml-2 underline" onClick={reloadStatus}>Retry</button></InlineAlert>}
      {status?.demoProvider && <InlineAlert tone="info" className="mb-4">Demo mode: responses are labelled [mock AI] and are not generated by a real AI model.</InlineAlert>}
      {patient && <InlineAlert tone="info" className="mb-4">{status?.patientDisclaimer ?? 'This assistant is not a doctor and cannot diagnose or prescribe. For urgent help, call 112/108 or Tele-MANAS 14416.'}</InlineAlert>}
      {patient && <details className="card mb-4 p-4"><summary className="cursor-pointer text-sm font-semibold text-brand">Guided health tools</summary><div className="mt-4 space-y-3"><WorkflowAgent onAsk={(question) => { setMessage(question); messageInput.current?.focus(); }} /><HealthGuide busy={busy} onAsk={(question) => { setMessage(question); messageInput.current?.focus(); }} /></div></details>}
      {!patient && <InlineAlert tone="warning" className="mb-4">Ask general questions only. Never enter patient details.</InlineAlert>}
      {status && !status.enabled && <InlineAlert tone="info" className="mb-4">AI chat is not enabled or configured. Contact your organization administrator. {patient && <Link className="underline" to="/emergency">Emergency help remains available.</Link>}</InlineAlert>}
      <div className="grid min-h-[20rem] flex-1 gap-5 xl:min-h-0 xl:grid-cols-[17rem_minmax(0,1fr)]">
        <Card className="flex min-h-[12rem] flex-col overflow-hidden xl:min-h-0">
          <CardHeader title="Conversations" action={<Button size="sm" variant="ghost" icon={RefreshCw} aria-label="Refresh conversations" onClick={reloadConversations} />} />
          {conversationsError ? <CardBody className="flex-1"><ErrorState message={conversationsError} onRetry={reloadConversations} /></CardBody> : conversationsLoading && !conversations ? <CardBody className="flex-1"><Skeleton className="h-20" /></CardBody> : conversations?.length ? (
            <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
              {conversations.map((item) => <li key={item.id} className={`flex items-center gap-1 px-3 py-2 ${selectedId === item.id ? 'bg-brand-50' : ''}`}>
                <button type="button" disabled={busy} aria-current={selectedId === item.id ? 'true' : undefined} onClick={() => { setSelectedId(item.id); setNewConversation(false); setError(null); }} className="min-w-0 flex-1 rounded px-1 py-1 text-left hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-wait disabled:opacity-60">
                  <span className="block truncate text-sm font-medium">{item.title || 'Conversation'}</span>
                  <span className="text-xs text-ink-muted">{dateTime(item.lastMessageAt)}</span>
                </button>
                <button type="button" aria-label="Delete conversation" disabled={busy} onClick={() => removeConversation(item.id)} className="rounded p-2 text-ink-faint hover:text-danger disabled:cursor-wait disabled:opacity-60"><Trash2 className="h-4 w-4" /></button>
              </li>)}
            </ul>
          ) : <CardBody className="flex flex-1 items-center"><p className="text-sm text-ink-muted">{status?.enabled ? 'Your conversations will appear here after your first successful message.' : 'Enable AI for this organization before starting a conversation.'}</p></CardBody>}
        </Card>
        <Card className="flex h-[32rem] min-h-0 flex-col xl:h-full">
          <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3">
            <div>
              <h2 className="text-sm font-semibold">{newConversation || !selectedId ? 'New conversation' : 'Conversation'}</h2>
              <p className="text-xs text-ink-muted">{selectedId ? 'Your private chat history' : 'Write your first message below to begin'}</p>
            </div>
            {busy && <span role="status" className="flex items-center gap-2 text-xs text-ink-muted"><span className="health-thinking" aria-hidden="true"><i/><i/><i/></span>Thinking…</span>}
          </div>
          <div ref={messagesPanel} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
            {loadingMessages && <Skeleton className="h-16" />}
            {!messages.length && !loadingMessages && <EmptyState icon={Bot} title={newConversation ? 'New conversation' : 'Start a conversation'} description={patient ? 'Ask a general health question. Please do not include your name, phone number or ID.' : 'Ask a clinical reference question without identifying patient details.'} />}
            {messages.map((item) => <div key={item.id} className={`health-chat-message max-w-[90%] rounded-2xl px-4 py-3 text-sm ${item.role === 'user' ? 'ml-auto bg-brand-fill text-white' : 'bg-surface-2 text-ink'}`}>
              {item.flags?.emergency && <div className="mb-2 font-semibold text-danger">Emergency guidance · <a href="tel:112" className="underline">Call 112</a> · <Link className="underline" to="/emergency">Emergency center</Link></div>}
              <p className="whitespace-pre-wrap">{item.content}</p>
            </div>)}
          </div>
          <div className="sticky bottom-0 z-10 shrink-0 border-t border-line bg-surface p-4 shadow-[0_-4px_12px_rgb(var(--shadow-rgb)/0.06)]">
            {error && <InlineAlert className="mb-3">{error}</InlineAlert>}
            <form onSubmit={send} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <Textarea ref={messageInput} label="Message" aria-label="Message" rows={4} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Type a general or synthetic question…" className="min-h-28 w-full" wrapperClassName="min-w-0 flex-1" />
              <Button type="submit" loading={busy} disabled={!message.trim() || busy} className="w-full shrink-0 sm:w-auto">Send</Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function AiSettingsPage() {
  const toast = useToast();
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/ai/settings')));
  const usage = useAsync(async () => unwrap(await api.get('/ai/usage', { params: { days: 30 } })));
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);

  useEffect(() => { if (data) setEnabled(data.enabled); }, [data]);

  const save = async (payload, success) => {
    setBusy(true);
    setActionError(null);
    try {
      await api.put('/ai/settings', payload);
      await refetch();
      toast.success(success);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="AI settings" description="Control whether this organization can use AI chat." />
      {error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : loading && !data ? <Skeleton className="h-72 max-w-3xl" /> : data && (
        <div className="max-w-4xl space-y-5">
          {actionError && <InlineAlert>{actionError}</InlineAlert>}
          <Card>
            <CardHeader title="AI availability" description="AI is off by default. Enable it to let organization members use the assistants." />
            <CardBody className="space-y-4">
              <p className="text-sm">Provider: <strong>{data.provider}</strong>{data.model && <> · model: <strong>{data.model}</strong></>} · {data.providerConfigured ? data.demoProvider ? 'Demo provider (mock responses)' : 'Configured' : 'Not configured'}</p>
              {!data.providerConfigured && <InlineAlert tone="warning">Configure a provider on the server before enabling a working assistant.</InlineAlert>}
              {data.provider === 'gemini' && <InlineAlert tone="warning">Demo AI: use synthetic questions only, never real patient data.</InlineAlert>}
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="mt-1 accent-brand" />
                <span><strong>Enable AI features for this organization</strong><span className="mt-1 block text-ink-muted">Members can use patient or doctor chat when a provider is configured. Do not enter sensitive patient details.</span></span>
              </label>
              <Button loading={busy} onClick={() => save({ enabled }, 'AI availability saved')}>Save availability</Button>
            </CardBody>
          </Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Requests (30 days)" value={number(usage.data?.totals.requests)} icon={Activity} loading={usage.loading} />
            <StatCard label="Tokens (30 days)" value={number(usage.data?.totals.tokens)} icon={Bot} loading={usage.loading} />
            <StatCard label="Active users (30 days)" value={number(usage.data?.totals.activeUsers)} icon={ShieldCheck} loading={usage.loading} />
          </div>
          {usage.error && <InlineAlert>{usage.error}</InlineAlert>}
          {data.limits && <p className="text-xs text-ink-muted">Limits: {number(data.limits.perUserRequestsPerDay)} requests per user/day · {number(data.limits.orgTokensPerDay)} tokens per organization/day.</p>}
        </div>
      )}
    </>
  );
}

export function AiOperationsOverview() {
  const [days, setDays] = useState('30');
  const { data, loading, error, refetch } = useAsync(async () => unwrap(await api.get('/platform/ai-usage', { params: { days } })), [days]);
  return (
    <>
      <PageHeader title="AI operations" description="Platform-wide usage counters only; prompts, responses and patient content are not shown."
        actions={<Select aria-label="Usage period" value={days} onChange={(event) => setDays(event.target.value)} wrapperClassName="w-36" options={[7, 30, 90].map((value) => ({ value: String(value), label: `Last ${value} days` }))} />} />
      {error ? <Card><ErrorState message={error} onRetry={refetch} /></Card> : (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-3">
            <StatCard label="AI requests" value={number(data?.totals.requests)} icon={Activity} loading={loading} />
            <StatCard label="Tokens processed" value={number(data?.totals.tokens)} icon={Bot} loading={loading} />
            <StatCard label="Organizations with usage" value={number(data?.organizations.length)} icon={ShieldCheck} loading={loading} />
          </div>
          <Card className="mb-5">
            <CardHeader title="Organization usage" description={`Provider: ${data?.provider ?? '—'} · model: ${data?.model ?? '—'}`} action={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={refetch}>Refresh</Button>} />
            {loading && !data ? <CardBody><Skeleton className="h-32" /></CardBody> : data?.organizations.length ? (
              <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b border-line text-xs text-ink-muted"><th className="px-5 py-3">Organization</th><th className="px-5 py-3">Requests</th><th className="px-5 py-3">Tokens</th><th className="px-5 py-3">Active users</th></tr></thead>
                <tbody>{data.organizations.map((org) => <tr key={org.organizationId} className="border-b border-line last:border-0"><td className="px-5 py-3 font-medium">{org.name}</td><td className="px-5 py-3">{number(org.requests)}</td><td className="px-5 py-3">{number(org.tokens)}</td><td className="px-5 py-3">{number(org.users)}</td></tr>)}</tbody>
              </table></div>
            ) : <CardBody><EmptyState icon={FileText} title="No usage in this period" description="Usage appears after an organization makes AI requests." /></CardBody>}
          </Card>
          <Card>
            <CardHeader title="Daily totals" description="Aggregated request and token counts." />
            {loading && !data ? <CardBody><Skeleton className="h-32" /></CardBody> : data?.days.length ? (
              <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead><tr className="border-b border-line text-xs text-ink-muted"><th className="px-5 py-3">Day</th><th className="px-5 py-3">Requests</th><th className="px-5 py-3">Tokens</th></tr></thead><tbody>
                {data.days.map((row) => <tr key={row.day} className="border-b border-line last:border-0"><td className="px-5 py-3">{row.day}</td><td className="px-5 py-3">{number(row.requests)}</td><td className="px-5 py-3">{number(row.tokens)}</td></tr>)}
              </tbody></table></div>
            ) : <CardBody><EmptyState icon={Activity} title="No daily usage yet" /></CardBody>}
          </Card>
        </>
      )}
    </>
  );
}
