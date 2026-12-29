import { app, safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";

const file = () => path.join(app.getPath("userData"), "settings.json");
let cache = null;

const KEY_FIELDS = {
  gateway: "apiKeyEnc",
  openrouter: "openrouterKeyEnc",
  groq: "groqKeyEnc",
  gemini: "geminiKeyEnc",
};
const PROVIDERS = new Set(["gateway", "openrouter", "groq", "gemini", "ollama"]);
const THEMES = new Set(["light", "dark", "system"]);
const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

export function readSettings() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    cache = {};
  }
  cache.recentFolders ??= [];
  return cache;
}

function persist() {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(cache, null, 2), "utf8");
}

function decrypt(field) {
  const s = readSettings();
  if (!s[field]) return "";
  try {
    return safeStorage.decryptString(Buffer.from(s[field], "base64"));
  } catch {
    return "";
  }
}

export function getProviderKey(provider) {
  const field = KEY_FIELDS[provider];
  return field ? decrypt(field) : "";
}

export function getApiKey() {
  return getProviderKey("gateway");
}

export function setKey(provider, key) {
  const field = KEY_FIELDS[provider];
  if (!field) throw new Error("This provider does not use an API key.");
  const s = readSettings();
  const trimmed = String(key ?? "").trim();
  if (!trimmed) return clearKey(provider);
  if (!safeStorage.isEncryptionAvailable())
    throw new Error("Windows credential encryption is unavailable on this machine.");
  s[field] = safeStorage.encryptString(trimmed).toString("base64");
  persist();
  return publicSettings();
}

export function clearKey(provider) {
  const field = KEY_FIELDS[provider];
  if (!field) throw new Error("This provider does not use an API key.");
  const s = readSettings();
  delete s[field];
  persist();
  return publicSettings();
}

export function setPreference(patch) {
  const s = readSettings();
  if (typeof patch?.provider === "string" && PROVIDERS.has(patch.provider)) s.provider = patch.provider;
  if (typeof patch?.model === "string" && patch.model.trim()) s.model = patch.model.trim();
  if (THEMES.has(patch?.theme)) s.theme = patch.theme;
  if (typeof patch?.ollamaUrl === "string" && patch.ollamaUrl.trim())
    s.ollamaUrl = patch.ollamaUrl.trim().replace(/\/+$/, "");
  if (Number.isFinite(patch?.fontSize)) s.fontSize = Math.min(20, Math.max(11, Math.round(patch.fontSize)));
  if (patch?.defaultMode === "Agent" || patch?.defaultMode === "Plan") s.defaultMode = patch.defaultMode;
  if (typeof patch?.autoOpenFolder === "boolean") s.autoOpenFolder = patch.autoOpenFolder;
  if (typeof patch?.autoDownloadUpdates === "boolean") s.autoDownloadUpdates = patch.autoDownloadUpdates;
  persist();
  return publicSettings();
}

export function touchFolder(folder) {
  const s = readSettings();
  const recent = [folder, ...(s.recentFolders ?? []).filter((f) => f !== folder)].slice(0, 8);
  s.recentFolders = recent;
  s.lastFolder = folder;
  persist();
}

export function publicSettings() {
  const s = readSettings();
  const provider = PROVIDERS.has(s.provider)
    ? s.provider
    : s.apiKeyEnc
      ? "gateway"
      : s.groqKeyEnc
        ? "groq"
        : s.geminiKeyEnc
          ? "gemini"
          : s.openrouterKeyEnc
            ? "openrouter"
            : "groq";
  const model =
    typeof s.model === "string" && s.model
      ? s.model
      : provider === "gateway"
        ? "openai/gpt-5.3-codex"
        : provider === "groq"
          ? "openai/gpt-oss-120b"
          : provider === "gemini"
            ? "gemini-3.8-flash"
            : provider === "openrouter"
              ? "z-ai/glm-5.3:free"
              : "qwen2.5-coder:1.5b";
  return {
    apiKeySet: Boolean(s.apiKeyEnc),
    openrouterKeySet: Boolean(s.openrouterKeyEnc),
    groqKeySet: Boolean(s.groqKeyEnc),
    geminiKeySet: Boolean(s.geminiKeyEnc),
    provider,
    model,
    theme: THEMES.has(s.theme) ? s.theme : "light",
    ollamaUrl: typeof s.ollamaUrl === "string" && s.ollamaUrl ? s.ollamaUrl : DEFAULT_OLLAMA_URL,
    fontSize: Number.isFinite(s.fontSize) ? s.fontSize : 13,
    defaultMode: s.defaultMode === "Plan" ? "Plan" : "Agent",
    autoOpenFolder: s.autoOpenFolder !== false,
    autoDownloadUpdates: s.autoDownloadUpdates !== false,
    recentFolders: s.recentFolders ?? [],
    lastFolder: s.lastFolder ?? null,
    version: app.getVersion(),
  };
}
