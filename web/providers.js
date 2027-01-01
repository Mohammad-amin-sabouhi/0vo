// Network bridge, provider presets and real model provider clients.
(() => {
'use strict';

/* ---------------- Network: native Android bridge with fetch fallback ---------------- */
const netPending = new Map();
let netSeq = 0;
window.__netResponse = (id, status, headersJson, body, error) => {
  const h = netPending.get(id); if (!h) return; netPending.delete(id);
  if (error) h.reject(new Error(error)); else h.resolve({ status: +status, headers: safeParse(headersJson) || {}, body: body || '' });
};
window.__netHead = (id, status, headersJson) => { netPending.get(id)?.onHead?.(+status, safeParse(headersJson) || {}); };
window.__netChunk = (id, text) => { netPending.get(id)?.onChunk?.(text || ''); };
window.__netClose = (id, status, body, error) => {
  const h = netPending.get(id); if (!h) return; netPending.delete(id);
  h.onClose?.({ status: +status, body: body || '', error: error || '' });
};
function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }
const nativeAvailable = () => typeof window.OvoNative !== 'undefined' && window.OvoNative && typeof window.OvoNative.netRequest === 'function';

function netRequest(method, url, headers = {}, body = null, timeoutSec = 60) {
  if (nativeAvailable()) {
    return new Promise((resolve, reject) => {
      const id = 'r' + (++netSeq);
      netPending.set(id, { resolve, reject });
      try { window.OvoNative.netRequest(id, method, url, JSON.stringify(headers), body == null ? '' : String(body), timeoutSec * 1000); }
      catch (e) { netPending.delete(id); reject(e); }
    });
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutSec * 1000);
  return fetch(url, { method, headers, body: body == null ? undefined : body, signal: ctl.signal })
    .then(async r => {
      const text = await r.text();
      const h = {}; r.headers.forEach((v, k) => h[k] = v);
      return { status: r.status, headers: h, body: text };
    })
    .catch(e => { throw new Error(e.name === 'AbortError' ? 'Request timed out' : (e.message || 'Network request failed')); })
    .finally(() => clearTimeout(timer));
}

function netStream(method, url, headers = {}, body = null, handlers = {}) {
  const id = 's' + (++netSeq);
  let aborted = false;
  if (nativeAvailable()) {
    netPending.set(id, handlers);
    try { window.OvoNative.netStream(id, method, url, JSON.stringify(headers), body == null ? '' : String(body), 180000); }
    catch (e) { netPending.delete(id); handlers.onError?.(e.message || 'Request failed'); }
  } else {
    const ctl = new AbortController();
    aborted = false;
    const handle = { abort() { aborted = true; ctl.abort(); } };
    (async () => {
      try {
        const r = await fetch(url, { method, headers, body: body == null ? undefined : body, signal: ctl.signal });
        handlers.onHead?.(r.status, {});
        const full = await r.text();
        if (full) handlers.onChunk?.(full);
        handlers.onClose?.({ status: r.status, body: '', error: '' });
      } catch (e) {
        if (aborted) handlers.onClose?.({ status: 0, body: '', error: 'aborted' });
        else handlers.onError?.(e.message || 'Network request failed');
      }
    })();
    return { abort() { aborted = true; ctl.abort(); netPending.delete(id); } };
  }
  return { abort() { aborted = true; try { window.OvoNative.netAbort(id); } catch {} netPending.delete(id); handlers.onClose?.({ status: 0, body: '', error: 'aborted' }); } };
}

/* ---------------- Provider presets ---------------- */
const PRESETS = [
  { id: 'pollinations', name: '0vo Free', kind: 'openai', baseUrl: 'https://text.pollinations.ai/openai', auth: 'none', mark: '0F',
    models: ['openai-fast'] },
  { id: 'openai', name: 'OpenAI', kind: 'openai', baseUrl: 'https://api.openai.com/v1', auth: 'bearer', mark: 'OA',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini', 'o4-mini'] },
  { id: 'anthropic', name: 'Anthropic', kind: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', auth: 'x-api-key', mark: 'AN',
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5', 'claude-3-7-sonnet-latest'] },
  { id: 'gemini', name: 'Google Gemini', kind: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', auth: 'goog', mark: 'G',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.0-flash'] },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai', baseUrl: 'https://openrouter.ai/api/v1', auth: 'bearer', mark: 'OR',
    models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4', 'google/gemini-2.5-flash', 'deepseek/deepseek-chat'] },
  { id: 'deepseek', name: 'DeepSeek', kind: 'openai', baseUrl: 'https://api.deepseek.com/v1', auth: 'bearer', mark: 'DS',
    models: ['deepseek-chat', 'deepseek-reasoner'] },
  { id: 'groq', name: 'Groq', kind: 'openai', baseUrl: 'https://api.groq.com/openai/v1', auth: 'bearer', mark: 'GQ',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b'] },
  { id: 'mistral', name: 'Mistral', kind: 'openai', baseUrl: 'https://api.mistral.ai/v1', auth: 'bearer', mark: 'MI',
    models: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'] },
  { id: 'xai', name: 'xAI', kind: 'openai', baseUrl: 'https://api.x.ai/v1', auth: 'bearer', mark: 'X',
    models: ['grok-3', 'grok-3-mini', 'grok-2-vision-1212'] },
  { id: 'together', name: 'Together AI', kind: 'openai', baseUrl: 'https://api.together.xyz/v1', auth: 'bearer', mark: 'T',
    models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'] },
  { id: 'perplexity', name: 'Perplexity', kind: 'openai', baseUrl: 'https://api.perplexity.ai', auth: 'bearer', mark: 'P',
    models: ['sonar', 'sonar-pro', 'sonar-reasoning'] },
  { id: 'ollama', name: 'Ollama (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:11434/v1', auth: 'none', mark: 'OL', models: [] },
  { id: 'lmstudio', name: 'LM Studio (local)', kind: 'openai', baseUrl: 'http://127.0.0.1:1234/v1', auth: 'none', mark: 'LM', models: [] },
  { id: 'custom', name: 'Custom (OpenAI-compatible)', kind: 'openai', baseUrl: '', auth: 'bearer', mark: 'AI', models: [] },
];

const AUTH_LABELS = { bearer: 'Bearer token', 'x-api-key': 'x-api-key header', goog: 'x-goog-api-key header', none: 'No authentication' };

function cleanBase(p) {
  let b = String(p.baseUrl || '').trim().replace(/\/+$/, '');
  b = b.replace(/\/chat\/completions$/i, '').replace(/\/messages$/i, '');
  return b;
}
function authHeaders(p) {
  const h = {};
  if (p.headers && typeof p.headers === 'object') Object.assign(h, p.headers);
  const auth = p.auth || (p.kind === 'anthropic' ? 'x-api-key' : p.kind === 'gemini' ? 'goog' : 'bearer');
  if (p.apiKey) {
    if (auth === 'bearer') h.Authorization = 'Bearer ' + p.apiKey;
    else if (auth === 'x-api-key') { h['x-api-key'] = p.apiKey; h['anthropic-version'] = h['anthropic-version'] || '2023-06-01'; }
    else if (auth === 'goog') h['x-goog-api-key'] = p.apiKey;
  }
  if (p.kind === 'anthropic') {
    h['anthropic-version'] = h['anthropic-version'] || '2023-06-01';
    h['anthropic-dangerous-direct-browser-access'] = 'true';
  }
  return h;
}
function errorMessage(status, body) {
  let msg = '';
  try { const j = JSON.parse(body); msg = j?.error?.message || j?.message || j?.error?.msg || (typeof j?.error === 'string' ? j.error : '') || j?.detail || ''; } catch { msg = String(body || '').replace(/<[^>]+>/g, ' ').trim().slice(0, 240); }
  if (!msg) msg = status ? `HTTP ${status}` : 'Network error';
  if (status === 401 || status === 403) msg = `Authentication failed (${status}). Check the API key. ${msg !== `HTTP ${status}` ? msg : ''}`.trim();
  else if (status === 429) msg = `Rate limit or quota reached (429). ${msg}`;
  else if (status === 404) msg = `Endpoint or model not found (404). Check the base URL and model ID. ${msg}`;
  else if (status >= 500) msg = `Provider error (${status}). ${msg}`;
  return msg;
}

/* ---------------- Model catalog per provider ---------------- */
async function listModels(p) {
  const base = cleanBase(p);
  if (!base) throw new Error('Base URL is missing');
  const headers = { ...authHeaders(p) };
  let url, method = 'GET', body = null;
  if (p.kind === 'gemini') url = `${base}/models?pageSize=200`;
  else if (p.kind === 'anthropic') { url = `${base}/models?limit=100`; }
  else url = `${base}/models`;
  const res = await netRequest(method, url, headers, body, 25);
  if (res.status < 200 || res.status >= 300) throw new Error(errorMessage(res.status, res.body));
  const j = safeParse(res.body);
  let items = j?.data || j?.models || [];
  if (!Array.isArray(items)) items = [];
  const ids = [];
  for (const it of items) {
    if (typeof it === 'string') { ids.push(it); continue; }
    let id = it.id || it.name || it.model || '';
    if (p.kind === 'gemini') id = String(id).replace(/^models\//, '');
    if (id) ids.push(id);
  }
  return [...new Set(ids)].sort();
}

async function testProvider(p) {
  const started = performance.now();
  try {
    const ids = await listModels(p);
    return { ok: true, ms: Math.round(performance.now() - started), models: ids, message: ids.length ? `Connected · ${ids.length} models available` : 'Connected · no models listed' };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - started), message: e.message || 'Connection failed' };
  }
}

/* ---------------- Message normalisation ---------------- */
function splitDataUrl(url) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url || '');
  return m ? { mime: m[1], data: m[2] } : null;
}

function toOpenAI(messages, system) {
  const out = [];
  if (system) out.push({ role: 'system', content: system });
  for (const m of messages) {
    if (m.role === 'tool') { out.push({ role: 'tool', tool_call_id: m.toolCallId, content: String(m.content ?? '') }); continue; }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      out.push({ role: 'assistant', content: m.content || null, tool_calls: m.toolCalls.map(t => ({ id: t.id, type: 'function', function: { name: t.name, arguments: JSON.stringify(t.args || {}) } })) });
      continue;
    }
    if (m.images?.length) {
      const parts = [{ type: 'text', text: m.content || '' }];
      for (const img of m.images) parts.push({ type: 'image_url', image_url: { url: img.dataUrl } });
      out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: parts });
    } else out.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content || '' });
  }
  return out;
}
function toAnthropic(messages, system) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'tool') {
      const block = { type: 'tool_result', tool_use_id: m.toolCallId, content: String(m.content ?? '') };
      const last = out[out.length - 1];
      if (last && last.role === 'user' && Array.isArray(last.content) && last.content.every(b => b.type === 'tool_result')) last.content.push(block);
      else out.push({ role: 'user', content: [block] });
      continue;
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      const blocks = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const t of m.toolCalls) blocks.push({ type: 'tool_use', id: t.id, name: t.name, input: t.args || {} });
      out.push({ role: 'assistant', content: blocks });
      continue;
    }
    if (m.images?.length) {
      const blocks = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const img of m.images) { const d = splitDataUrl(img.dataUrl); if (d) blocks.push({ type: 'image', source: { type: 'base64', media_type: d.mime, data: d.data } }); }
      out.push({ role: 'user', content: blocks });
    } else {
      // Anthropic requires alternating roles and non-empty content; merge consecutive same-role turns.
      const role = m.role === 'assistant' ? 'assistant' : 'user';
      const last = out[out.length - 1];
      if (last && last.role === role) last.content += '\n\n' + (m.content || '');
      else out.push({ role, content: m.content || '' });
    }
  }
  return out;
}
function toGemini(messages, system) {
  const contents = [];
  for (const m of messages) {
    if (m.role === 'tool' || m.role === 'assistant' && m.toolCalls?.length) continue;
    const role = m.role === 'assistant' ? 'model' : 'user';
    const parts = [];
    if (m.content) parts.push({ text: m.content });
    for (const img of m.images || []) { const d = splitDataUrl(img.dataUrl); if (d) parts.push({ inlineData: { mimeType: d.mime, data: d.data } }); }
    if (!parts.length) continue;
    const last = contents[contents.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else contents.push({ role, parts });
  }
  return { systemInstruction: system ? { parts: [{ text: system }] } : undefined, contents };
}

/* ---------------- Streaming chat ---------------- */
// messages: [{role:'user'|'assistant'|'tool', content, images?, toolCalls?, toolCallId?}]
// opts: { system, tools, signal, temperature, onDelta, onReasoning }
// returns Promise<{ text, reasoning, toolCalls:[{id,name,args}], usage, finishReason }>
function streamChat(provider, model, messages, opts = {}) {
  return new Promise((resolve, reject) => {
    if (!provider) return reject(new Error('No provider selected'));
    if (!model) return reject(new Error('No model selected'));
    if (!cleanBase(provider)) return reject(new Error('Provider base URL is missing'));
    const kind = provider.kind || 'openai';
    const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...authHeaders(provider) };
    let url, body;
    const temperature = typeof opts.temperature === 'number' ? opts.temperature : undefined;
    if (kind === 'anthropic') {
      url = `${cleanBase(provider)}/messages`;
      body = { model, max_tokens: 8192, stream: true, messages: toAnthropic(messages, opts.system) };
      if (opts.system) body.system = opts.system;
      if (temperature != null) body.temperature = temperature;
      if (opts.tools?.length) body.tools = opts.tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters }));
    } else if (kind === 'gemini') {
      url = `${cleanBase(provider)}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
      const g = toGemini(messages, opts.system);
      body = { contents: g.contents };
      if (g.systemInstruction) body.systemInstruction = g.systemInstruction;
      body.generationConfig = {};
      if (temperature != null) body.generationConfig.temperature = temperature;
      if (opts.tools?.length) body.tools = [{ functionDeclarations: opts.tools.map(t => ({ name: t.name, description: t.description, parameters: t.parameters })) }];
      body.safetySettings = [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
      ];
    } else {
      url = `${cleanBase(provider)}/chat/completions`;
      body = { model, stream: true, messages: toOpenAI(messages, opts.system) };
      if (temperature != null) body.temperature = temperature;
      if (opts.tools?.length) body.tools = opts.tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
    }

    const out = { text: '', reasoning: '', toolCalls: [], usage: null, finishReason: '' };
    let status = 0, rawBody = '', buffer = '', closed = false, stream = null;
    const finish = (err) => {
      if (closed) return; closed = true;
      if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
      if (err) reject(err instanceof Error ? err : new Error(String(err)));
      else if (status && (status < 200 || status >= 300)) reject(new Error(errorMessage(status, rawBody)));
      else {
        out.toolCalls = out.toolCalls.filter(Boolean).map(t => ({ id: t.id || ('call_' + Math.random().toString(36).slice(2, 10)), name: t.name, args: safeParse(t.args || '{}') || {} }));
        resolve(out);
      }
    };
    const onAbort = () => { finish(new Error('aborted')); try { stream?.abort(); } catch {} };
    if (opts.signal) {
      if (opts.signal.aborted) return finish(new Error('aborted'));
      opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    function handleEvent(data) {
      if (!data || data === '[DONE]') return;
      let j; try { j = JSON.parse(data); } catch { return; }
      if (Array.isArray(j)) { j.forEach(handleJson); return; }
      handleJson(j);
    }
    function handleJson(j) {
      if (kind === 'anthropic') {
        const t = j.type;
        if (t === 'error') { rawBody = JSON.stringify(j); status = status || 500; return; }
        if (t === 'message_start') { if (j.message?.usage) out.usage = { input: j.message.usage.input_tokens, output: j.message.usage.output_tokens }; return; }
        if (t === 'content_block_start') {
          const cb = j.content_block;
          if (cb?.type === 'tool_use') out.toolCalls[j.index] = { id: cb.id, name: cb.name, args: '' };
          return;
        }
        if (t === 'content_block_delta') {
          const d = j.delta;
          if (d?.type === 'text_delta' && d.text) { out.text += d.text; opts.onDelta?.(d.text); }
          else if (d?.type === 'thinking_delta' && d.thinking) { out.reasoning += d.thinking; opts.onReasoning?.(d.thinking); }
          else if (d?.type === 'input_json_delta') { const tc = out.toolCalls[j.index]; if (tc) tc.args += d.partial_json || ''; }
          return;
        }
        if (t === 'message_delta') {
          if (j.delta?.stop_reason) out.finishReason = j.delta.stop_reason;
          if (j.usage?.output_tokens != null) { out.usage = { ...(out.usage || {}), output: j.usage.output_tokens }; }
          return;
        }
        return;
      }
      if (kind === 'gemini') {
        if (j.error) { rawBody = JSON.stringify(j); status = status || (j.error.code || 500); return; }
        const cand = j.candidates?.[0];
        if (cand) {
          if (cand.finishReason) out.finishReason = cand.finishReason;
          for (const part of cand.content?.parts || []) {
            if (part.text && !part.thought) { out.text += part.text; opts.onDelta?.(part.text); }
            else if (part.text && part.thought) { out.reasoning += part.text; opts.onReasoning?.(part.text); }
            if (part.functionCall) { out.toolCalls.push({ id: 'call_' + Math.random().toString(36).slice(2, 10), name: part.functionCall.name, args: JSON.stringify(part.functionCall.args || {}) }); }
          }
        }
        if (j.usageMetadata) out.usage = { input: j.usageMetadata.promptTokenCount, output: j.usageMetadata.candidatesTokenCount };
        return;
      }
      // OpenAI-compatible
      if (j.error) { rawBody = JSON.stringify(j); status = status || 500; return; }
      if (j.usage) out.usage = { input: j.usage.prompt_tokens, output: j.usage.completion_tokens, total: j.usage.total_tokens };
      const c = j.choices?.[0];
      if (!c) return;
      if (c.finish_reason) out.finishReason = c.finish_reason;
      const d = c.delta || c.message || {};
      if (typeof d.reasoning_content === 'string' && d.reasoning_content) { out.reasoning += d.reasoning_content; opts.onReasoning?.(d.reasoning_content); }
      else if (typeof d.reasoning === 'string' && d.reasoning) { out.reasoning += d.reasoning; opts.onReasoning?.(d.reasoning); }
      if (typeof d.content === 'string' && d.content) { out.text += d.content; opts.onDelta?.(d.content); }
      if (Array.isArray(d.tool_calls)) {
        for (const tc of d.tool_calls) {
          const idx = tc.index ?? out.toolCalls.length;
          const cur = out.toolCalls[idx] ||= { id: '', name: '', args: '' };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
        }
      }
    }
    function feed(text) {
      buffer += text;
      let nl;
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl).replace(/\r$/, ''); buffer = buffer.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data) { try { handleEvent(data); } catch (e) { /* ignore malformed event */ } }
      }
    }

    stream = netStream('POST', url, headers, JSON.stringify(body), {
      onHead(st) { status = st; },
      onChunk(text) {
        if (status && (status < 200 || status >= 300)) { rawBody += text; return; }
        feed(text);
        if (kind === 'openai' && rawBody.length > 4096) rawBody = rawBody.slice(-2048);
        if (status && (status < 200 || status >= 300)) return;
        rawBody = rawBody.length > 2048 ? rawBody.slice(-2048) : rawBody;
      },
      onClose({ status: st, body: rest, error }) {
        if (st) status = st;
        if (rest && (status < 200 || status >= 300 || !status)) rawBody += rest;
        if (error && error !== 'aborted' && !out.text && !out.toolCalls.length) {
          if (buffer.trim()) feed('\n');
          return finish(new Error(error));
        }
        if (buffer.trim()) feed('\n');
        if (!out.text && !out.toolCalls.length && status && (status < 200 || status >= 300)) return finish(new Error(errorMessage(status, rawBody)));
        if (!out.text && !out.toolCalls.length && !out.reasoning && out.finishReason && !['stop', 'end_turn', 'length', 'max_tokens', 'STOP'].includes(out.finishReason)) {
          return finish(new Error('Generation stopped: ' + out.finishReason));
        }
        finish();
      },
      onError(msg) { finish(new Error(msg || 'Connection failed')); },
    });
  });
}

/* ---------------- Tools the agent can call ---------------- */
const TOOL_DEFS = [
  { name: 'web_search', description: 'Search the real web fast using several free engines (FreeSerp, DuckDuckGo, Bing, Mojeek, SearX, Wikipedia, Google News). Returns titles, links, domains, dates and snippets. Use it for news, prices, facts, people, products or anything that may have changed.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Search query' }, size: { type: 'integer', description: 'Number of results, 1 to 10. Default 8.' }, fresh: { type: 'string', description: 'Optional recency filter: day, week, month or year.' }, lang: { type: 'string', description: 'Optional language code, e.g. en or fa.' }, published_from: { type: 'string', description: 'Optional start date, YYYY-MM-DD.' }, published_to: { type: 'string', description: 'Optional end date, YYYY-MM-DD.' } }, required: ['query'] } },
  { name: 'web_fetch', description: 'Open a web page URL and return its readable text. Use after web_search or when the user gives a link.', parameters: { type: 'object', properties: { url: { type: 'string', description: 'Full http(s) URL' } }, required: ['url'] } },
  { name: 'calculator', description: 'Evaluate an arithmetic expression precisely.', parameters: { type: 'object', properties: { expression: { type: 'string', description: 'e.g. (1250*0.18)+45' } }, required: ['expression'] } },
  { name: 'current_time', description: 'Get the current date and time on the user device.', parameters: { type: 'object', properties: {} } },
  { name: 'save_memory', description: 'Save an important fact, preference or detail about the user to long-term memory. Use when the user shares personal info, preferences, projects or things to remember.', parameters: { type: 'object', properties: { name: { type: 'string', description: 'Short title' }, desc: { type: 'string', description: 'The fact to remember' }, category: { type: 'string', description: 'Category: Preferences, Facts or Projects' }, pinned: { type: 'boolean', description: 'Pin to top' } }, required: ['name', 'desc'] } },
  { name: 'create_automation', description: 'Create a scheduled automation that runs by itself on the device. Use when the user asks for a daily/recurring task, a reminder routine or a scheduled check.', parameters: { type: 'object', properties: { name: { type: 'string', description: 'Short name' }, prompt: { type: 'string', description: 'The instruction to run each time' }, trigger: { type: 'string', enum: ['Manual', 'Daily', 'Every 6 hours', 'Every 12 hours'], description: 'Schedule' }, time: { type: 'string', description: 'For Daily: optional hour in 24h HH:MM, e.g. 09:00' } }, required: ['name', 'prompt', 'trigger'] } },
  { name: 'cancel_automation', description: 'Stop, disable or delete an existing automation. Use when the user cancels or pauses a scheduled task.', parameters: { type: 'object', properties: { name: { type: 'string', description: 'Name of the automation to cancel' }, query: { type: 'string', description: 'Words to find it if the name is not exact' }, remove: { type: 'boolean', description: 'Delete it instead of just disabling' } }, required: ['name'] } },
  { name: 'list_automations', description: 'List the automations the user has, with their schedule and last run.', parameters: { type: 'object', properties: {} } },
  { name: 'add_task', description: 'Add a task to the user task list. Use for one-time or repeating to-dos the user asks to track.', parameters: { type: 'object', properties: { name: { type: 'string', description: 'Task title' }, due: { type: 'string', description: 'Optional due date, YYYY-MM-DD' }, repeat: { type: 'string', enum: ['none', 'daily', 'weekly'], description: 'Repeat rule. Default none.' }, note: { type: 'string', description: 'Optional short note' } }, required: ['name'] } },
  { name: 'complete_task', description: 'Mark a task as done. Use when the user says a task is finished.', parameters: { type: 'object', properties: { name: { type: 'string', description: 'Task title or part of it' } }, required: ['name'] } },
  { name: 'list_tasks', description: 'List the user tasks with due dates and status.', parameters: { type: 'object', properties: {} } },
  { name: 'save_goal', description: 'Create a goal on the Goals board. Use when the user states a goal or plan to track.', parameters: { type: 'object', properties: { name: { type: 'string', description: 'Goal title' }, desc: { type: 'string', description: 'Optional description' }, due: { type: 'string', description: 'Optional due date, YYYY-MM-DD' }, priority: { type: 'string', enum: ['Low', 'Medium', 'High'], description: 'Priority' }, tasks: { type: 'array', items: { type: 'string' }, description: 'Optional step titles' } }, required: ['name'] } },
];
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36';
function decodeEntities(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&nbsp;/g, ' ');
}
function stripHtml(html) {
  let title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
  let body = html
    .replace(/<(script|style|noscript|svg|template|iframe|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  body = decodeEntities(body).replace(/[ \t\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  return { title: decodeEntities(title), text: body };
}
function calc(expr) {
  const src = String(expr || '').replace(/\^/g, '**').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/π/g, 'Math.PI');
  if (!/^[\d\s+\-*/().%eE,**MathPIsqrt]+$/.test(src)) throw new Error('Only numbers and + - * / ( ) % ^ sqrt are allowed');
  const allowed = src.replace(/\bsqrt\b/g, 'Math.sqrt');
  const val = Function('"use strict"; return (' + allowed + ')')();
  if (typeof val !== 'number' || !isFinite(val)) throw new Error('Expression did not produce a number');
  return String(+val.toFixed(10));
}
function fmtDate(v) {
  if (!v) return '';
  const s = String(v);
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : s.slice(0, 16);
}
async function freeSerpSearch(args) {
  const q = String(args.query || '').trim();
  const size = Math.max(1, Math.min(10, parseInt(args.size, 10) || 8));
  let url = 'https://freeserp.ai/api.php?index=web&q=' + encodeURIComponent(q) + '&size=' + size + '&agent=Ovo/1.4&project=0vo';
  if (args.fresh) url += '&fresh=' + encodeURIComponent(String(args.fresh));
  if (args.lang) url += '&lang=' + encodeURIComponent(String(args.lang));
  if (args.published_from) url += '&published_from=' + encodeURIComponent(String(args.published_from));
  if (args.published_to) url += '&published_to=' + encodeURIComponent(String(args.published_to));
  const res = await netRequest('GET', url, { Accept: 'application/json' }, null, 30);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const j = safeParse(res.body);
  if (!j || j.ok === false) throw new Error(j?.error || 'Bad response');
  const rows = Array.isArray(j.results) ? j.results : [];
  if (!rows.length) throw new Error('No results');
  const out = rows.map((r, i) => {
    const lines = [`${i + 1}. ${String(r.title || r.domain || 'Result').trim()}`];
    if (r.url) lines.push(String(r.url));
    else if (r.domain) lines.push(String(r.domain));
    const meta = [];
    if (r.domain && r.url && !String(r.url).includes(r.domain)) meta.push(r.domain);
    const d = fmtDate(r.published_at || r.crawled_at);
    if (d) meta.push((r.published_at ? 'Published ' : 'Seen ') + d);
    if (meta.length) lines.push(meta.join(' | '));
    if (r.snippet) lines.push(String(r.snippet).replace(/\s+/g, ' ').trim());
    return lines.join('\n');
  });
  const head = `FreeSerp results for "${q}" (${rows.length} shown):`;
  return head + '\n\n' + out.join('\n\n') + '\n\nCite sources with their domain and date. If results are weak or old, say so.';
}
async function duckSearch(q) {
  const res = await netRequest('POST', 'https://html.duckduckgo.com/html/', {
    'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Accept: 'text/html',
  }, 'q=' + encodeURIComponent(q), 25);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const html = res.body;
  const results = [];
  const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<\/div>)/g;
  let m;
  while ((m = re.exec(html)) && results.length < 7) {
    let link = decodeEntities(m[1]);
    const ud = /[?&]uddg=([^&]+)/.exec(link);
    if (ud) { try { link = decodeURIComponent(ud[1]); } catch {} }
    if (link.startsWith('//')) link = 'https:' + link;
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    const snippet = decodeEntities((m[3] || '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (title) results.push(`${results.length + 1}. ${title}\n${link}${snippet ? '\n' + snippet : ''}`);
  }
  if (!results.length) throw new Error('No results');
  return results.join('\n\n');
}
async function liteDuckSearch(q) {
  const res = await netRequest('GET', 'https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q), { 'User-Agent': UA, Accept: 'text/html' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const html = res.body;
  const out = [];
  const re = /<a[^>]*class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 7) {
    let link = decodeEntities(m[1]);
    const ud = /[?&]uddg=([^&]+)/.exec(link);
    if (ud) { try { link = decodeURIComponent(ud[1]); } catch {} }
    if (link.startsWith('//')) link = 'https:' + link;
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    if (title && /^https?:\/\//.test(link)) out.push(`${out.length + 1}. ${title}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function bingSearch(q) {
  const res = await netRequest('GET', 'https://www.bing.com/search?q=' + encodeURIComponent(q) + '&count=10&format=rss', { 'User-Agent': UA, Accept: 'application/rss+xml,text/xml' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const out = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?(?:<description>([\s\S]*?)<\/description>)?[\s\S]*?<\/item>/g;
  let m;
  while ((m = re.exec(res.body)) && out.length < 8) {
    const title = decodeEntities(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')).trim();
    const link = decodeEntities(m[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const snippet = decodeEntities((m[3] || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (title && link) out.push(`${out.length + 1}. ${title}\n${link}${snippet ? '\n' + snippet : ''}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function mojeekSearch(q) {
  const res = await netRequest('GET', 'https://www.mojeek.com/search?q=' + encodeURIComponent(q), { 'User-Agent': UA, Accept: 'text/html' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const html = res.body;
  const out = [];
  const re = /<a[^>]*class="ob"[^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 8) {
    const link = decodeEntities(m[1]);
    const title = decodeEntities(m[2].replace(/<[^>]+>/g, '')).trim();
    if (title) out.push(`${out.length + 1}. ${title}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return out.join('\n\n');
}
async function searxSearch(q) {
  const instances = ['https://searx.be', 'https://search.bus-hit.me', 'https://searx.tiekoetter.com'];
  let lastErr;
  for (const base of instances) {
    try {
      const res = await netRequest('GET', base + '/search?q=' + encodeURIComponent(q) + '&format=json', { 'User-Agent': UA, Accept: 'application/json' }, null, 15);
      if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
      const j = safeParse(res.body);
      const rows = Array.isArray(j?.results) ? j.results : [];
      const out = rows.slice(0, 8).map((r, i) => `${i + 1}. ${String(r.title || '').trim()}\n${r.url}${r.content ? '\n' + String(r.content).replace(/\s+/g, ' ').trim() : ''}`).filter(s => s.length > 4);
      if (!out.length) throw new Error('No results');
      return out.join('\n\n');
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('SearX failed');
}
async function wikipediaSearch(q) {
  const res = await netRequest('GET', 'https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=' + encodeURIComponent(q) + '&srlimit=5&format=json&origin=*', { Accept: 'application/json' }, null, 15);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const j = safeParse(res.body);
  const rows = j?.query?.search || [];
  if (!rows.length) throw new Error('No results');
  const out = rows.map((r, i) => {
    const snip = String(r.snippet || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    return `${i + 1}. ${r.title} (Wikipedia)\nhttps://en.wikipedia.org/wiki/${encodeURIComponent(String(r.title).replace(/ /g, '_'))}\n${snip}`;
  });
  return 'Wikipedia results:\n\n' + out.join('\n\n');
}
async function googleNewsSearch(q) {
  const res = await netRequest('GET', 'https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=en-US&gl=US&ceid=US:en', { 'User-Agent': UA, Accept: 'application/rss+xml,text/xml' }, null, 20);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const out = [];
  const re = /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?(?:<pubDate>([\s\S]*?)<\/pubDate>)?[\s\S]*?<\/item>/g;
  let m;
  while ((m = re.exec(res.body)) && out.length < 8) {
    const title = decodeEntities(m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const link = decodeEntities(m[2].replace(/<!\[CDATA\[|\]\]>/g, '').trim());
    const d = m[3] ? new Date(m[3].trim()) : null;
    const date = d && !isNaN(d) ? d.toISOString().slice(0, 10) : '';
    if (title && link) out.push(`${out.length + 1}. ${title}${date ? ' (' + date + ')' : ''}\n${link}`);
  }
  if (!out.length) throw new Error('No results');
  return 'News results:\n\n' + out.join('\n\n');
}
async function ddgInstantAnswer(q) {
  const res = await netRequest('GET', 'https://api.duckduckgo.com/?q=' + encodeURIComponent(q) + '&format=json&no_html=1&skip_disambig=1', { Accept: 'application/json' }, null, 12);
  if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
  const j = safeParse(res.body);
  const text = String(j?.AbstractText || j?.Answer || '').trim();
  if (!text) throw new Error('No instant answer');
  const src = j?.AbstractURL ? '\nSource: ' + j.AbstractURL : '';
  return `Instant answer for "${q}":\n${text}${src}`;
}

/* Multi-engine search: race the two fastest engines, fall back through the rest.
   At least one of seven free sources almost always answers, so search never stalls. */
const SEARCH_STATS = { wins: {}, last: '', calls: 0, fails: 0 };
function searchEngineOrder() {
  const all = ['freeserp', 'duck', 'bing', 'searx', 'mojeek', 'google-news', 'wikipedia', 'ddg-ia', 'lite-duck'];
  const win = SEARCH_STATS.wins;
  const preferred = Object.keys(win).sort((a, b) => (win[b] || 0) - (win[a] || 0)).slice(0, 2);
  const rest = all.filter(e => !preferred.includes(e));
  return [...preferred, ...rest];
}
const SEARCH_RUNNERS = {
  'freeserp': async (q, args) => freeSerpSearch({ ...args, query: q }),
  'duck': q => duckSearch(q),
  'bing': q => bingSearch(q),
  'searx': q => searxSearch(q),
  'mojeek': q => mojeekSearch(q),
  'google-news': q => googleNewsSearch(q),
  'wikipedia': q => wikipediaSearch(q),
  'ddg-ia': q => ddgInstantAnswer(q),
  'lite-duck': q => liteDuckSearch(q),
};
function raceSearches(runners, ms) {
  return new Promise((resolve, reject) => {
    let pending = runners.length, done = false;
    const errors = [];
    const timer = setTimeout(() => { if (!done) { done = true; reject(errors.length ? errors[0] : new Error('Search timed out')); } }, ms);
    if (!pending) { clearTimeout(timer); return reject(new Error('No search engines')); }
    for (const r of runners) {
      r.then(v => { if (!done) { done = true; clearTimeout(timer); resolve(v); } })
        .catch(e => { errors.push(e); if (!done && --pending === 0) { done = true; clearTimeout(timer); reject(errors[0]); } });
    }
  });
}
async function multiSearch(q, args) {
  const order = searchEngineOrder();
  // Round 1: race the two engines the app trusts most. 9 s budget.
  const fast = order.slice(0, 2).map(n => SEARCH_RUNNERS[n](q, args).then(r => { SEARCH_STATS.wins[n] = (SEARCH_STATS.wins[n] || 0) + 1; return r; }));
  try { const r = await raceSearches(fast, 9000); SEARCH_STATS.last = q; SEARCH_STATS.calls++; return r; }
  catch (e) { /* fall through to the wider pool */ }
  // Round 2: race the next four engines. 12 s budget.
  const mid = order.slice(2, 6).map(n => SEARCH_RUNNERS[n](q, args).then(r => { SEARCH_STATS.wins[n] = (SEARCH_STATS.wins[n] || 0) + 1; return r; }));
  try { const r = await raceSearches(mid, 12000); SEARCH_STATS.calls++; return r; }
  catch (e) { /* last resort */ }
  // Round 3: everything else, one after another.
  for (const n of order.slice(6)) {
    try { const r = await SEARCH_RUNNERS[n](q, args); SEARCH_STATS.wins[n] = (SEARCH_STATS.wins[n] || 0) + 1; SEARCH_STATS.calls++; return r; }
    catch (e) { /* try the next engine */ }
  }
  SEARCH_STATS.calls++; SEARCH_STATS.fails++;
  throw new Error('All web search engines failed. Check your internet connection.');
}
async function runTool(name, args) {
  args = args && typeof args === 'object' ? args : {};
  try {
    if (window.App && window.App.toolRunners && typeof window.App.toolRunners[name] === 'function') {
      return await window.App.toolRunners[name](args);
    }
    if (name === 'calculator') return calc(args.expression);
    if (name === 'current_time') return new Date().toString() + ' (' + Intl.DateTimeFormat().resolvedOptions().timeZone + ')';
    if (name === 'web_fetch') {
      let url = String(args.url || '').trim();
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      const res = await netRequest('GET', url, { 'User-Agent': 'Mozilla/5.0 (Linux; Android) OvoAgent', Accept: 'text/html,application/xhtml+xml,text/plain' }, null, 25);
      if (res.status < 200 || res.status >= 300) return `Could not fetch ${url} (HTTP ${res.status})`;
      const ct = String(res.headers['content-type'] || '').toLowerCase();
      if (ct.includes('text/plain') || ct.includes('application/json')) return res.body.slice(0, 7000);
      const { title, text } = stripHtml(res.body);
      return `URL: ${url}\nTitle: ${title || '(none)'}\n\n${text.slice(0, 7000)}`;
    }
    if (name === 'web_search') {
      const q = String(args.query || '').trim();
      if (!q) return 'Empty query';
      try { return await multiSearch(q, args); }
      catch (e) { return 'Search failed: ' + (e.message || 'all engines failed'); }
    }
    return 'Unknown tool: ' + name;
  } catch (e) {
    return 'Tool error: ' + (e.message || String(e));
  }
}

window.Ovo = window.Ovo || {};
Object.assign(window.Ovo, {
  Net: { request: netRequest, stream: netStream, native: nativeAvailable },
  PRESETS, AUTH_LABELS, cleanBase, authHeaders, errorMessage, listModels, testProvider, streamChat,
  TOOL_DEFS, runTool, parseDataUrl: splitDataUrl, freeSerpSearch, multiSearch, searchEngineOrder, SEARCH_STATS,
});
})();
