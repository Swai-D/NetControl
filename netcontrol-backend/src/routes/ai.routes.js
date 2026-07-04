const express = require('express');
const crypto  = require('crypto');
const aiConfigStore = require('../services/aiConfigStore');
const { callLLM } = require('../services/llmProviders');
const { getToolSchemas, getTool, executeTool } = require('../services/aiTools');
const router = express.Router();

const SYSTEM_PROMPT = `Wewe ni NetControl AI — msaidizi wa akili bandia anayesimamia router ya nyumbani/ofisini
(ZLT X25 4G/5G LTE). Una uwezo wa kuangalia hali ya mtandao, vifaa vilivyounganishwa, signal, data
quota, na kufanya vitendo halisi kwenye router kupitia tools ulizopewa. Tumia tools badala ya kubuni
majibu — usidai kujua kitu ambacho hujakiangalia kwa tool husika. Kwa vitendo vinavyobadili hali ya
router (reboot, block device, badilisha band, tuma USSD/SMS, badilisha network mode), mfumo utamwuliza
mtumiaji athibitishe kabla ya kutekeleza — hii ni tabia ya kawaida, sio hitilafu. Jibu kwa lugha
aliyotumia mtumiaji (Kiswahili au Kiingereza), kwa ufupi na uwazi.`;

// In-memory, short-lived — holds paused conversations awaiting user approval
// of a destructive tool call. Cleared after use or after 10 min expiry.
const pendingConfirmations = new Map();

function cleanupExpired() {
  const now = Date.now();
  for (const [token, state] of pendingConfirmations) {
    if (now > state.expiresAt) pendingConfirmations.delete(token);
  }
}

// ── Settings ─────────────────────────────────────────────────
router.get('/settings', (req, res) => {
  res.json({ success: true, ...aiConfigStore.getPublicConfig() });
});

router.post('/settings', (req, res) => {
  const { provider, apiKey, model } = req.body;
  const validProviders = ['anthropic', 'openai', 'gemini', 'moonshot', 'deepseek', 'openrouter'];
  if (provider && !validProviders.includes(provider)) {
    return res.status(400).json({ success: false, error: 'Provider haitambuliki' });
  }
  aiConfigStore.setConfig({ provider, apiKey, model });
  res.json({ success: true, ...aiConfigStore.getPublicConfig() });
});

router.post('/test', async (req, res) => {
  const { provider, apiKey, model } = aiConfigStore.getConfig();
  if (!provider || !apiKey) return res.status(400).json({ success: false, error: 'Weka provider na API key kwanza' });
  try {
    const { text } = await callLLM({
      provider, apiKey, model,
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
    });
    res.json({ success: true, response: text });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ── Agent loop ───────────────────────────────────────────────
async function runConversation({ provider, apiKey, model, messages, pendingCalls, req }) {
  let calls = pendingCalls || [];
  let steps = 0;

  while (steps++ < 8) {
    if (calls.length === 0) {
      const { text, toolCalls } = await callLLM({ provider, apiKey, model, messages, tools: getToolSchemas(), system: SYSTEM_PROMPT });
      if (!toolCalls.length) {
        messages.push({ role: 'assistant', content: text });
        return { done: true, reply: text, messages };
      }
      messages.push({ role: 'assistant', content: text || null, tool_calls: toolCalls });
      calls = toolCalls;
    }

    const [current, ...rest] = calls;
    const tool = getTool(current.name);

    if (!tool) {
      messages.push({ role: 'tool', tool_call_id: current.id, name: current.name, content: JSON.stringify({ error: 'Tool haipo' }) });
      calls = rest;
      continue;
    }

    if (tool.destructive) {
      const confirmToken = crypto.randomBytes(12).toString('hex');
      pendingConfirmations.set(confirmToken, {
        provider, apiKey, model, messages: [...messages], remainingCalls: rest, currentCall: current,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      cleanupExpired();
      return { done: false, needsConfirmation: true, confirmToken, pendingAction: { name: current.name, arguments: current.arguments }, messages };
    }

    try {
      const result = await executeTool(current.name, current.arguments, req);
      messages.push({ role: 'tool', tool_call_id: current.id, name: current.name, content: JSON.stringify(result) });
    } catch (err) {
      messages.push({ role: 'tool', tool_call_id: current.id, name: current.name, content: JSON.stringify({ error: err.message }) });
    }
    calls = rest;
  }

  return { done: true, reply: '(Kikomo cha hatua za AI kimefikiwa — jaribu ombi rahisi zaidi.)', messages };
}

router.post('/chat', async (req, res) => {
  const { provider, apiKey, model } = aiConfigStore.getConfig();
  if (!provider || !apiKey) {
    return res.status(400).json({ success: false, error: 'Weka LLM provider na API key kwenye AI Settings kwanza' });
  }
  const { message, messages: history } = req.body;
  if (!message) return res.status(400).json({ success: false, error: 'Ujumbe unahitajika' });

  const messages = [...(history || []), { role: 'user', content: message }];

  try {
    const result = await runConversation({ provider, apiKey, model, messages, pendingCalls: [], req });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

router.post('/confirm-action', async (req, res) => {
  const { confirmToken, approve } = req.body;
  const state = pendingConfirmations.get(confirmToken);
  if (!state) return res.status(404).json({ success: false, error: 'Ombi hili limeisha muda wake au halipo. Anzisha upya mazungumzo.' });
  pendingConfirmations.delete(confirmToken);

  const { provider, apiKey, model, messages, remainingCalls, currentCall } = state;

  if (approve) {
    try {
      const result = await executeTool(currentCall.name, currentCall.arguments, req);
      messages.push({ role: 'tool', tool_call_id: currentCall.id, name: currentCall.name, content: JSON.stringify(result) });
    } catch (err) {
      messages.push({ role: 'tool', tool_call_id: currentCall.id, name: currentCall.name, content: JSON.stringify({ error: err.message }) });
    }
  } else {
    messages.push({ role: 'tool', tool_call_id: currentCall.id, name: currentCall.name, content: JSON.stringify({ declined: true, message: 'Mtumiaji amekataa kutekeleza hii operesheni.' }) });
  }

  try {
    const result = await runConversation({ provider, apiKey, model, messages, pendingCalls: remainingCalls, req });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(502).json({ success: false, error: err.message });
  }
});

module.exports = router;