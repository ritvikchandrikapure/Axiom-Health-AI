import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/httpErrors.js';

/**
 * Provider contract:  complete({ system, messages:[{role,content}], maxTokens, documents?:[{mediaType, base64}], purpose })
 *                     -> { text, usage:{ inputTokens, outputTokens }, model }
 * Failures are mapped to a generic AppError. Provider messages (which can echo request data) and keys are never exposed.
 */
const unavailable = () => new AppError(503, 'AI_UNAVAILABLE', 'The AI service is not available right now. Please try again later.');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createAnthropicProvider({ apiKey, model, timeoutMs = 45000, fetchImpl = fetch, retries = 1, backoffMs = 600 }) {
  const call = async (body) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body),
      });
    } finally { clearTimeout(timer); }
  };

  return {
    name: 'anthropic',
    async complete({ system, messages, maxTokens, documents = [] }) {
      const last = messages.length - 1;
      const body = {
        model, max_tokens: maxTokens, system,
        messages: messages.map((m, i) => ({
          role: m.role,
          content: i === last && m.role === 'user' && documents.length
            ? [...documents.map((d) => (d.mediaType === 'application/pdf'
              ? { type: 'document', source: { type: 'base64', media_type: d.mediaType, data: d.base64 } }
              : { type: 'image', source: { type: 'base64', media_type: d.mediaType, data: d.base64 } })), { type: 'text', text: m.content }]
            : m.content,
        })),
      };
      let res;
      for (let attempt = 0; ; attempt++) {
        try { res = await call(body); } catch { if (attempt >= retries) throw unavailable(); await sleep(backoffMs * (attempt + 1)); continue; }
        if (res.ok) break;
        const transient = res.status === 429 || res.status === 529 || res.status >= 500;
        if (transient && attempt < retries) { await sleep(backoffMs * (attempt + 1)); continue; }
        throw res.status === 429 || res.status === 529 ? unavailable() : new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service could not process this request.');
      }
      let data;
      try { data = await res.json(); } catch { throw new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service returned an unreadable response.'); }
      const text = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (!text) throw new AppError(502, 'AI_EMPTY_RESPONSE', 'The AI service returned an empty answer. Please try again.');
      return { text, model: data.model ?? model, usage: { inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 } };
    },
  };
}

export function createGeminiProvider({ apiKey, model, timeoutMs = 45000, fetchImpl = fetch, retries = 1, backoffMs = 600 }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const call = async (body, signal) => fetchImpl(endpoint, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify(body),
  });

  return {
    name: 'gemini',
    async complete({ system, messages, maxTokens, documents = [] }) {
      const last = messages.length - 1;
      const body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((message, index) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [
            ...(index === last && message.role === 'user'
              ? documents.map((document) => ({ inlineData: { mimeType: document.mediaType, data: document.base64 } }))
              : []),
            { text: message.content },
          ],
        })),
        generationConfig: { maxOutputTokens: maxTokens },
      };

      let response;
      for (let attempt = 0; ; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          response = await call(body, controller.signal);
        } catch {
          if (attempt >= retries) throw unavailable();
          await sleep(backoffMs * (attempt + 1));
          continue;
        } finally {
          clearTimeout(timer);
        }

        if (response.ok) break;
        const transient = response.status === 429 || response.status >= 500;
        if (transient && attempt < retries) {
          await sleep(backoffMs * (attempt + 1));
          continue;
        }
        throw transient ? unavailable() : new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service could not process this request.');
      }

      let data;
      try {
        data = await response.json();
      } catch {
        throw new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service returned an unreadable response.');
      }
      const text = (data.candidates?.[0]?.content?.parts ?? [])
        .map((part) => typeof part.text === 'string' ? part.text : '')
        .filter(Boolean)
        .join('\n')
        .trim();
      if (!text) throw new AppError(502, 'AI_EMPTY_RESPONSE', 'The AI service returned an empty answer. Please try again.');
      return {
        text,
        model: data.modelVersion ?? model,
        usage: {
          inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
        },
      };
    },
  };
}

/** Deterministic stand-in so the whole feature can be demoed and tested without a key. Output is clearly marked. */
export function createMockProvider() {
  const tokens = (s) => Math.ceil(String(s).length / 4);
  return {
    name: 'mock',
    async complete({ system, messages, purpose, documents = [] }) {
      const last = messages.at(-1)?.content ?? '';
      let text;
      if (purpose === 'chart_summary') {
        text = '[mock AI]\nSnapshot: adult patient with the history below.\nActive issues: see recent visits.\nRecent visits: summarised from signed notes.\nMedications issued: as listed in the chart.\nAllergies: as recorded.\nGaps or things to verify: this is a demo summary; connect a real AI provider for real output.';
      } else if (purpose === 'note_draft') {
        const raw = last.replace(/<<<[^>]+>>>/g, '').trim();
        const first = raw.split(/[.\n]/)[0].slice(0, 120) || 'Not stated';
        text = JSON.stringify({ chiefComplaint: first, notes: `[mock AI] ${raw.slice(0, 600)}`, plan: '', vitals: {}, diagnoses: [], flags: ['Demo output: only the dictation was reformatted.'] });
      } else if (purpose === 'extraction') {
        text = JSON.stringify({
          documentType: 'lab_report', reportDate: null, sourceName: 'Demo Lab',
          tests: [{ name: 'Hemoglobin', value: '13.5', unit: 'g/dL', referenceRange: '12.0-15.5', flag: 'normal', confidence: 0.92 }, { name: 'Fasting glucose', value: '112', unit: 'mg/dL', referenceRange: '70-100', flag: 'high', confidence: 0.74 }],
          medications: [], summary: `[mock AI] Demo extraction of a ${documents[0]?.mediaType ?? 'document'}. Not real data.`, overallConfidence: 0.8, warnings: ['This is mock output, not a real reading of the file.'],
        });
      } else if (purpose === 'doctor_chat') {
        text = `[mock AI] Clinical reference answer to: "${String(last).slice(0, 120)}". Verify against current guidelines and the drug label. Decisions remain yours.`;
      } else {
        text = `[mock AI] I'm an AI assistant. Here is some general information about: "${String(last).slice(0, 120)}". This is not medical advice; please talk to your doctor about your own situation.`;
      }
      return { text, model: 'mock-1', usage: { inputTokens: tokens(system) + messages.reduce((n, m) => n + tokens(m.content), 0), outputTokens: tokens(text) } };
    },
  };
}

let cached;
export function getProvider() {
  if (cached) return cached;
  const env = getEnv();
  if (env.AI_PROVIDER === 'anthropic') cached = createAnthropicProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL, timeoutMs: env.AI_REQUEST_TIMEOUT_MS });
  else if (env.AI_PROVIDER === 'gemini') cached = createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, timeoutMs: env.AI_REQUEST_TIMEOUT_MS });
  else if (env.AI_PROVIDER === 'mock') cached = createMockProvider();
  else throw unavailable();
  return cached;
}
export const resetProvider = () => { cached = undefined; };
export const providerName = () => getEnv().AI_PROVIDER;
