export const OPENROUTER_URL = "https://openrouter.ai/api/v1";
export const GROQ_URL = "https://api.groq.com/openai/v1";
export const GEMINI_OPENAI_URL = "https://generativelanguage.googleapis.com/v1beta/openai";

export const OPENAI_COMPAT_PROVIDERS = Object.freeze({
  openrouter: {
    baseUrl: OPENROUTER_URL,
    label: "OpenRouter",
    extraHeaders: { "X-Title": "Anyway" },
    defaultModel: "z-ai/glm-5.3:free",
    docsUrl: "https://openrouter.ai/keys",
    keyMissingMessage: "Add your OpenRouter key in Settings to use free hosted models.",
  },
  groq: {
    baseUrl: GROQ_URL,
    label: "Groq",
    extraHeaders: {},
    defaultModel: "openai/gpt-oss-120b",
    docsUrl: "https://console.groq.com/keys",
    keyMissingMessage: "Add your free Groq key in Settings to use ultra-fast hosted models.",
  },
  gemini: {
    baseUrl: GEMINI_OPENAI_URL,
    label: "Google Gemini",
    extraHeaders: {},
    defaultModel: "gemini-3.8-flash",
    docsUrl: "https://aistudio.google.com/app/apikey",
    keyMissingMessage: "Add your free Google AI Studio key in Settings to use Gemini models.",
  },
});

/** Verified fallback free models (no Ollama required). */
export const FREE_CLOUD_MODELS = Object.freeze([
  // Groq free tier (ultra-fast OpenAI-compatible)
  {
    id: "openai/gpt-oss-120b",
    name: "GPT-OSS 120B",
    provider: "groq",
    free: true,
    note: "Free tier · flagship coding on Groq",
  },
  {
    id: "openai/gpt-oss-20b",
    name: "GPT-OSS 20B",
    provider: "groq",
    free: true,
    note: "Free tier · fast edits on Groq",
  },
  {
    id: "qwen/qwen3.8-27b",
    name: "Qwen 3.8 27B",
    provider: "groq",
    free: true,
    note: "Free tier · multilingual coding on Groq",
  },
  // Google Gemini free tier (AI Studio)
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    provider: "gemini",
    free: true,
    note: "Free tier · fast coding & reasoning",
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    free: true,
    note: "Free tier · high-volume lightweight",
  },
  // OpenRouter live-verified :free fallback catalog
  {
    id: "z-ai/glm-5.3:free",
    name: "GLM 5.3",
    provider: "openrouter",
    free: true,
    note: "Free on OpenRouter · 1M context",
  },
  {
    id: "nvidia/nemotron-3-ultra-550b-a55b:free",
    name: "Nemotron 3 Ultra",
    provider: "openrouter",
    free: true,
    note: "Free on OpenRouter · 1M context",
  },
  {
    id: "google/gemma-4-31b-it:free",
    name: "Gemma 4 31B",
    provider: "openrouter",
    free: true,
    note: "Free on OpenRouter · 256k context",
  },
  {
    id: "google/gemma-4-26b-a4b-it:free",
    name: "Gemma 4 26B A4B",
    provider: "openrouter",
    free: true,
    note: "Free on OpenRouter · 256k context",
  },
  {
    id: "prime-intellect/intellect-4:free",
    name: "INTELLECT-4",
    provider: "openrouter",
    free: true,
    note: "Free on OpenRouter · 1M context",
  },
  {
    id: "nvidia/nemotron-3.5-lightning:free",
    name: "Nemotron 3.5 Lightning",
    provider: "openrouter",
    free: true,
    note: "Free on OpenRouter · fast 1M context",
  },
]);

export function isOpenAiCompatProvider(provider) {
  return Object.hasOwn(OPENAI_COMPAT_PROVIDERS, provider);
}

export function normalizeOpenRouterFreeModels(payload, limit = 10) {
  const list = Array.isArray(payload?.data) ? payload.data : [];
  const free = [];
  for (const item of list) {
    const id = String(item?.id ?? "").trim();
    if (!id.endsWith(":free") || id.startsWith("~")) continue;
    const rawName = String(item?.name ?? id).replace(/\s*\(free\)\s*$/i, "");
    const name = rawName.includes(":") ? rawName.split(":").slice(1).join(":").trim() : rawName;
    const ctx = Number(item?.context_length ?? 0);
    const ctxLabel = ctx >= 1_000_000 ? "1M context" : ctx >= 200_000 ? `${Math.round(ctx / 1000)}k context` : "";
    free.push({
      id,
      name: name || id,
      provider: "openrouter",
      free: true,
      note: ctxLabel ? `Free on OpenRouter · ${ctxLabel}` : "Free on OpenRouter",
    });
    if (free.length >= Math.max(1, Math.min(20, limit))) break;
  }
  return free;
}

export function providerDisplayName(provider) {
  if (isOpenAiCompatProvider(provider)) return OPENAI_COMPAT_PROVIDERS[provider].label;
  if (provider === "gateway") return "Vercel AI Gateway";
  return "Ollama · local";
}

export function buildCompatRequestInit(provider, apiKey, body, signal) {
  const config = OPENAI_COMPAT_PROVIDERS[provider];
  if (!config) throw new Error(`Unsupported hosted provider: ${provider}`);
  if (!apiKey) throw new Error(config.keyMissingMessage);
  return {
    url: `${config.baseUrl}/chat/completions`,
    init: {
      method: "POST",
      signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...config.extraHeaders,
      },
      body: JSON.stringify(body),
    },
  };
}
