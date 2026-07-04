// Unified adapter so the rest of the app never has to know which LLM
// provider is active. Uses one INTERNAL message format everywhere:
//
//   { role: 'user'|'assistant', content: string }
//   { role: 'assistant', content: string|null, tool_calls: [{id,name,arguments}] }
//   { role: 'tool', tool_call_id, name, content: <string, the tool result> }
//
// Each provider function converts internal → native wire format, calls the
// API, then converts the native response back → the same normalized shape:
//   { text, toolCalls: [{id, name, arguments}] }

const PROVIDER_DEFAULTS = {
  anthropic:  { baseUrl: 'https://api.anthropic.com/v1/messages',                    defaultModel: 'claude-sonnet-4-5' },
  openai:     { baseUrl: 'https://api.openai.com/v1/chat/completions',              defaultModel: 'gpt-4o' },
  gemini:     { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/models', defaultModel: 'gemini-2.0-flash' },
  moonshot:   { baseUrl: 'https://api.moonshot.ai/v1/chat/completions',             defaultModel: 'moonshot-v1-8k' },
  deepseek:   { baseUrl: 'https://api.deepseek.com/chat/completions',               defaultModel: 'deepseek-chat' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1/chat/completions',           defaultModel: 'anthropic/claude-3.5-sonnet' },
};

function getDefaults(provider) { return PROVIDER_DEFAULTS[provider] || null; }

// ── Anthropic ──────────────────────────────────────────────────
function toAnthropicMessages(messages) {
  return messages.map(m => {
    if (m.role === 'tool') {
      return { role: 'user', content: [{ type: 'tool_result', tool_use_id: m.tool_call_id, content: m.content }] };
    }
    if (m.role === 'assistant' && m.tool_calls?.length) {
      const blocks = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      m.tool_calls.forEach(tc => blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.arguments }));
      return { role: 'assistant', content: blocks };
    }
    return { role: m.role, content: m.content };
  });
}

async function callAnthropic({ apiKey, model, messages, tools, system }) {
  const anthTools = (tools || []).map(t => ({ name: t.name, description: t.description, input_schema: t.parameters }));

  const res = await fetch(PROVIDER_DEFAULTS.anthropic.baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: model || PROVIDER_DEFAULTS.anthropic.defaultModel,
      max_tokens: 1024,
      system,
      messages: toAnthropicMessages(messages),
      ...(anthTools.length ? { tools: anthTools } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `Anthropic error ${res.status}`);

  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const toolCalls = (data.content || []).filter(b => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, arguments: b.input }));
  return { text, toolCalls };
}

// ── OpenAI-compatible (OpenAI, Moonshot, DeepSeek, OpenRouter) ──
function toOpenAIMessages(messages, system) {
  const out = system ? [{ role: 'system', content: system }] : [];
  messages.forEach(m => {
    if (m.role === 'tool') {
      out.push({ role: 'tool', tool_call_id: m.tool_call_id, content: m.content });
    } else if (m.role === 'assistant' && m.tool_calls?.length) {
      out.push({
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.tool_calls.map(tc => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: JSON.stringify(tc.arguments) } })),
      });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  });
  return out;
}

async function callOpenAICompatible({ baseUrl, apiKey, model, messages, tools, system, extraHeaders }) {
  const oaTools = (tools || []).map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}`, ...(extraHeaders || {}) },
    body: JSON.stringify({
      model,
      messages: toOpenAIMessages(messages, system),
      ...(oaTools.length ? { tools: oaTools } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `API error ${res.status}`);

  const choice = data.choices?.[0]?.message;
  const text = choice?.content || '';
  const toolCalls = (choice?.tool_calls || []).map(tc => ({
    id: tc.id, name: tc.function.name,
    arguments: (() => { try { return JSON.parse(tc.function.arguments); } catch { return {}; } })(),
  }));
  return { text, toolCalls };
}

// ── Gemini ───────────────────────────────────────────────────
function toGeminiContents(messages) {
  return messages.map(m => {
    if (m.role === 'tool') {
      return { role: 'user', parts: [{ functionResponse: { name: m.name, response: { result: m.content } } }] };
    }
    if (m.role === 'assistant' && m.tool_calls?.length) {
      return { role: 'model', parts: m.tool_calls.map(tc => ({ functionCall: { name: tc.name, args: tc.arguments } })) };
    }
    return { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content || '' }] };
  });
}

async function callGemini({ apiKey, model, messages, tools, system }) {
  const m = model || PROVIDER_DEFAULTS.gemini.defaultModel;
  const url = `${PROVIDER_DEFAULTS.gemini.baseUrl}/${m}:generateContent?key=${apiKey}`;
  const geminiTools = tools?.length ? [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parameters: t.parameters })) }] : undefined;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: toGeminiContents(messages),
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      ...(geminiTools ? { tools: geminiTools } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `Gemini error ${res.status}`);

  const parts = data.candidates?.[0]?.content?.parts || [];
  const text = parts.filter(p => p.text).map(p => p.text).join('\n');
  const toolCalls = parts.filter(p => p.functionCall).map((p, i) => ({ id: `call_${i}`, name: p.functionCall.name, arguments: p.functionCall.args || {} }));
  return { text, toolCalls };
}

// ── Dispatcher ─────────────────────────────────────────────────
async function callLLM({ provider, apiKey, model, messages, tools, system }) {
  if (!apiKey) throw new Error('Hakuna API key iliyowekwa kwa provider hii');
  const defaults = getDefaults(provider);
  if (!defaults) throw new Error(`Provider "${provider}" haitambuliki`);
  const usedModel = model || defaults.defaultModel;

  if (provider === 'anthropic') return callAnthropic({ apiKey, model: usedModel, messages, tools, system });
  if (provider === 'gemini')    return callGemini({ apiKey, model: usedModel, messages, tools, system });
  if (provider === 'openrouter') {
    return callOpenAICompatible({ baseUrl: defaults.baseUrl, apiKey, model: usedModel, messages, tools, system,
      extraHeaders: { 'HTTP-Referer': 'https://netcontrol.local', 'X-Title': 'NetControl' } });
  }
  // openai, moonshot, deepseek — all OpenAI-compatible
  return callOpenAICompatible({ baseUrl: defaults.baseUrl, apiKey, model: usedModel, messages, tools, system });
}

module.exports = { callLLM, getDefaults, PROVIDER_DEFAULTS };