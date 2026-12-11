import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnthropicProvider, createGeminiProvider, createMockProvider } from '../../../backend/src/services/ai/provider.js';

const okBody = (text = 'Hello', usage = { input_tokens: 12, output_tokens: 5 }) => ({ content: [{ type: 'text', text }], usage, model: 'claude-test' });
const fakeFetch = (responses) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (r instanceof Error) throw r;
    return { ok: r.status === 200, status: r.status, json: async () => r.body };
  };
  fn.calls = calls;
  return fn;
};
const make = (fetchImpl, extra = {}) => createAnthropicProvider({ apiKey: 'sk-ant-SECRET-KEY-123', model: 'claude-sonnet-5-5', backoffMs: 1, fetchImpl, ...extra });
const geminiResponse = (text = 'Hello') => ({
  candidates: [{ content: { parts: [{ text }] } }],
  usageMetadata: { promptTokenCount: 19, candidatesTokenCount: 7 },
  modelVersion: 'gemini-test',
});
const makeGemini = (fetchImpl, extra = {}) => createGeminiProvider({ apiKey: 'google-test-key', model: 'gemini-test-model', backoffMs: 1, fetchImpl, ...extra });

test('Gemini request maps chat roles, system instructions, output limit and document parts', async () => {
  const f = fakeFetch([{ status: 200, body: geminiResponse('Real response') }]);
  const result = await makeGemini(f).complete({
    system: 'Follow safety rules',
    messages: [{ role: 'user', content: 'Summarize this' }, { role: 'assistant', content: 'Ready' }, { role: 'user', content: 'Extract values' }],
    documents: [{ mediaType: 'application/pdf', base64: 'PDFDATA' }, { mediaType: 'image/png', base64: 'IMAGEDATA' }],
    maxTokens: 321,
  });
  const call = f.calls[0];
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent');
  assert.equal(call.init.headers['x-goog-api-key'], 'google-test-key');
  assert.deepEqual(call.body.systemInstruction, { parts: [{ text: 'Follow safety rules' }] });
  assert.deepEqual(call.body.generationConfig, { maxOutputTokens: 321 });
  assert.deepEqual(call.body.contents.map((item) => item.role), ['user', 'model', 'user']);
  assert.deepEqual(call.body.contents[2].parts, [
    { inlineData: { mimeType: 'application/pdf', data: 'PDFDATA' } },
    { inlineData: { mimeType: 'image/png', data: 'IMAGEDATA' } },
    { text: 'Extract values' },
  ]);
  assert.deepEqual(result, { text: 'Real response', model: 'gemini-test', usage: { inputTokens: 19, outputTokens: 7 } });
});

test('Gemini retries transient errors and never leaks provider errors or keys', async () => {
  const recovered = fakeFetch([{ status: 429, body: {} }, { status: 200, body: geminiResponse('Recovered') }]);
  assert.equal((await makeGemini(recovered).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] })).text, 'Recovered');
  assert.equal(recovered.calls.length, 2);

  const failed = fakeFetch([{ status: 500, body: { error: { message: 'key google-test-key and private text' } } }]);
  await assert.rejects(() => makeGemini(failed).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (error) => {
    assert.equal(error.code, 'AI_UNAVAILABLE');
    assert.ok(!JSON.stringify({ message: error.message, details: error.details }).includes('google-test-key'));
    assert.ok(!JSON.stringify({ message: error.message, details: error.details }).includes('private text'));
    return true;
  });
});

test('Gemini rejects non-retryable errors and empty or unreadable responses', async () => {
  const unauthorized = fakeFetch([{ status: 403, body: {} }]);
  await assert.rejects(() => makeGemini(unauthorized).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (error) => error.code === 'AI_PROVIDER_ERROR');
  assert.equal(unauthorized.calls.length, 1);

  const empty = fakeFetch([{ status: 200, body: { candidates: [] } }]);
  await assert.rejects(() => makeGemini(empty).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (error) => error.code === 'AI_EMPTY_RESPONSE');
  const unreadable = async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad response'); } });
  await assert.rejects(() => makeGemini(unreadable).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (error) => error.code === 'AI_PROVIDER_ERROR');
});

test('Gemini aborts a hung request at the configured timeout', async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(() => makeGemini(hang, { timeoutMs: 30, retries: 0 }).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (error) => error.code === 'AI_UNAVAILABLE');
});

test('request shape: endpoint, auth headers, model, system prompt, messages and token cap', async () => {
  const f = fakeFetch([{ status: 200, body: okBody('Hi there') }]);
  const r = await make(f).complete({ system: 'SYS', messages: [{ role: 'user', content: 'Hello' }], maxTokens: 321 });
  const c = f.calls[0];
  assert.equal(c.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(c.init.method, 'POST');
  assert.equal(c.init.headers['x-api-key'], 'sk-ant-SECRET-KEY-123');
  assert.equal(c.init.headers['anthropic-version'], '2023-06-01');
  assert.deepEqual([c.body.model, c.body.system, c.body.max_tokens], ['claude-sonnet-5-5', 'SYS', 321]);
  assert.deepEqual(c.body.messages, [{ role: 'user', content: 'Hello' }]);
  assert.deepEqual(r, { text: 'Hi there', model: 'claude-test', usage: { inputTokens: 12, outputTokens: 5 } });
});

test('documents are attached to the LAST user message as document/image blocks', async () => {
  const f = fakeFetch([{ status: 200, body: okBody('{}') }]);
  await make(f).complete({ system: 's', maxTokens: 100, messages: [{ role: 'user', content: 'extract' }], documents: [{ mediaType: 'application/pdf', base64: 'AAA' }, { mediaType: 'image/png', base64: 'BBB' }] });
  const content = f.calls[0].body.messages[0].content;
  assert.deepEqual(content[0], { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'AAA' } });
  assert.deepEqual(content[1], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'BBB' } });
  assert.deepEqual(content[2], { type: 'text', text: 'extract' });
});

test('multiple text blocks are joined; non-text blocks are ignored', async () => {
  const f = fakeFetch([{ status: 200, body: { content: [{ type: 'text', text: 'A' }, { type: 'tool_use', name: 'x' }, { type: 'text', text: 'B' }], usage: {} } }]);
  assert.equal((await make(f).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] })).text, 'A\nB');
});

test('transient errors (429/529/5xx and network failures) are retried once, then succeed', async () => {
  for (const first of [{ status: 429, body: {} }, { status: 529, body: {} }, { status: 503, body: {} }, new Error('socket hang up')]) {
    const f = fakeFetch([first, { status: 200, body: okBody('recovered') }]);
    assert.equal((await make(f).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] })).text, 'recovered');
    assert.equal(f.calls.length, 2);
  }
});

test('persistent failure becomes a generic error: no provider text, no API key', async () => {
  const leaky = { status: 500, body: { error: { message: 'bad request for key sk-ant-SECRET-KEY-123 and patient Asha Verma' } } };
  for (const resp of [leaky, new Error('connect ECONNREFUSED sk-ant-SECRET-KEY-123')]) {
    const f = fakeFetch([resp, resp, resp]);
    await assert.rejects(() => make(f).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (e) => {
      assert.ok(['AI_UNAVAILABLE', 'AI_PROVIDER_ERROR'].includes(e.code), e.code);
      assert.ok(!/sk-ant|Asha|ECONNREFUSED/.test(JSON.stringify({ m: e.message, d: e.details })));
      return true;
    });
    assert.equal(f.calls.length, 2, 'one retry then give up');
  }
});

test('client errors (400/401/403) are not retried', async () => {
  for (const status of [400, 401, 403]) {
    const f = fakeFetch([{ status, body: {} }]);
    await assert.rejects(() => make(f).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (e) => e.code === 'AI_PROVIDER_ERROR');
    assert.equal(f.calls.length, 1, `status ${status}`);
  }
});

test('empty answers and unreadable bodies are errors, not blank replies', async () => {
  await assert.rejects(() => make(fakeFetch([{ status: 200, body: { content: [], usage: {} } }])).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (e) => e.code === 'AI_EMPTY_RESPONSE');
  const bad = async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad json'); } });
  await assert.rejects(() => make(bad).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (e) => e.code === 'AI_PROVIDER_ERROR');
});

test('a hung request is aborted after the timeout', async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const t0 = Date.now();
  await assert.rejects(() => make(hang, { timeoutMs: 30, retries: 0 }).complete({ system: 's', maxTokens: 10, messages: [{ role: 'user', content: 'q' }] }), (e) => e.code === 'AI_UNAVAILABLE');
  assert.ok(Date.now() - t0 < 2000);
});

test('mock provider: persona by purpose, clearly labelled, valid JSON for structured purposes', async () => {
  const m = createMockProvider();
  const patient = await m.complete({ system: 'ask your doctor', purpose: 'patient_chat', messages: [{ role: 'user', content: 'What is anemia?' }] });
  assert.match(patient.text, /\[mock AI\]/); assert.match(patient.text, /not medical advice/); assert.ok(!/Clinical reference/.test(patient.text), 'patient prompt mentioning "doctor" must not select the doctor persona');
  assert.match((await m.complete({ system: 's', purpose: 'doctor_chat', messages: [{ role: 'user', content: 'q' }] })).text, /Clinical reference/);
  const note = JSON.parse((await m.complete({ system: 's', purpose: 'note_draft', messages: [{ role: 'user', content: '<<<UNTRUSTED_DICTATION>>>\nCough for 3 days. No fever.\n<<<END_UNTRUSTED_DICTATION>>>' }] })).text);
  assert.equal(note.chiefComplaint, 'Cough for 3 days'); assert.deepEqual(note.diagnoses, []);
  const ex = JSON.parse((await m.complete({ system: 's', purpose: 'extraction', documents: [{ mediaType: 'application/pdf', base64: 'x' }], messages: [{ role: 'user', content: 'x' }] })).text);
  assert.ok(ex.warnings.some((w) => /mock/i.test(w)));
  const r = await m.complete({ system: 's', purpose: 'patient_chat', messages: [{ role: 'user', content: 'x' }] });
  assert.ok(r.usage.inputTokens > 0 && r.usage.outputTokens > 0);
});
