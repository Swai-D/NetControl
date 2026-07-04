// In-memory AI provider configuration. Resets on backend restart —
// same tradeoff as apiKeyStore.js. Swap to encrypted file/DB later if needed.

let config = {
  provider: null,   // 'anthropic' | 'openai' | 'gemini' | 'moonshot' | 'deepseek' | 'openrouter'
  apiKey: null,
  model: null,
};

function setConfig({ provider, apiKey, model }) {
  if (provider !== undefined) config.provider = provider;
  if (apiKey !== undefined && apiKey !== '') config.apiKey = apiKey; // empty string = "don't change"
  if (model !== undefined) config.model = model;
}

function getConfig() {
  return { ...config };
}

function getPublicConfig() {
  return {
    provider: config.provider,
    model: config.model,
    hasKey: !!config.apiKey,
    maskedKey: config.apiKey ? `${config.apiKey.slice(0, 6)}...${config.apiKey.slice(-4)}` : null,
  };
}

function clearConfig() {
  config = { provider: null, apiKey: null, model: null };
}

module.exports = { setConfig, getConfig, getPublicConfig, clearConfig };