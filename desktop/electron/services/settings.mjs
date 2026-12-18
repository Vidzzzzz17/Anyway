import { app, safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";
import { EMBEDDED_MODEL } from "./embedded-engine.mjs";
import { CredentialStorageUnavailable, decryptSetting, encryptSetting, packSettings, unpackHistory,
  writeSettingsAtomically } from "./settings-disk.mjs";

const file = () => path.join(app.getPath("userData"), "settings.json");
let cache = null;
let lockedHistory = false;

const KEY_FIELDS = new Map([["gateway", "apiKeyEnc"], ["openrouter", "openrouterKeyEnc"]]);
const PROVIDERS = new Set(["gateway", "openrouter", "ollama", "embedded"]);
const THEMES = new Set(["light", "dark", "system"]);
const DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434";

export function readSettings() {
  if (cache) return cache;
  let disk;
  try {
    disk = JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error("Anyway couldn’t read settings; the saved file was left unchanged.");
    disk = {};
  }
  if (!disk || typeof disk !== "object" || Array.isArray(disk)) {
    throw new Error("Anyway couldn’t read settings; the saved file was left unchanged.");
  }
  const enabled = disk.rememberWorkspaceHistory !== false;
  const { data, locked } = enabled ? unpackHistory(disk, safeStorage) :
    { data: { recentFolders: [], lastFolder: null }, locked: false };
  lockedHistory = locked;
  cache = { ...disk, ...data };
  if (Object.hasOwn(disk, "recentFolders") || Object.hasOwn(disk, "lastFolder") ||
      (!enabled && Object.hasOwn(disk, "workspaceHistoryEnc"))) {
    try { persist(); } catch { /* Leave the original untouched if migration cannot complete. */ }
  }
  return cache;
}

function persist() {
  const value = packSettings(cache, safeStorage, lockedHistory);
  writeSettingsAtomically(file(), value);
}

function decrypt(field) {
  const s = readSettings();
  if (!s[field]) return "";
  try {
    return decryptSetting(s[field], safeStorage);
  } catch {
    return "";
  }
}

export function getProviderKey(provider) {
  const field = KEY_FIELDS.get(provider);
  return field ? decrypt(field) : "";
}

export function getApiKey() {
  return getProviderKey("gateway");
}

export function setKey(provider, key) {
  const field = KEY_FIELDS.get(provider);
  if (!field) throw new Error("This provider does not use an API key.");
  const s = readSettings();
  if (typeof key !== "string" || key.length > 4096) throw new Error("Enter a valid API key.");
  const trimmed = key.trim();
  if (!trimmed) return clearKey(provider);
  const previous = s[field];
  s[field] = encryptSetting(trimmed, safeStorage);
  try { persist(); } catch (error) {
    if (previous === undefined) delete s[field];
    else s[field] = previous;
    throw error;
  }
  return publicSettings();
}

export function clearKey(provider) {
  const field = KEY_FIELDS.get(provider);
  if (!field) throw new Error("This provider does not use an API key.");
  const s = readSettings();
  const previous = s[field];
  delete s[field];
  try { persist(); } catch (error) {
    if (previous !== undefined) s[field] = previous;
    throw error;
  }
  return publicSettings();
}

export function setPreference(patch) {
  const s = readSettings();
  if (typeof patch?.provider === "string" && PROVIDERS.has(patch.provider)) s.provider = patch.provider;
  if (typeof patch?.model === "string" && patch.model.trim()) s.model = patch.model.trim();
  if (s.provider === "embedded") s.model = EMBEDDED_MODEL;
  if (THEMES.has(patch?.theme)) s.theme = patch.theme;
  if (typeof patch?.ollamaUrl === "string" && patch.ollamaUrl.trim())
    s.ollamaUrl = patch.ollamaUrl.trim().replace(/\/+$/, "");
  if (Number.isFinite(patch?.fontSize)) s.fontSize = Math.min(20, Math.max(11, Math.round(patch.fontSize)));
  if (patch?.defaultMode === "Agent" || patch?.defaultMode === "Plan") s.defaultMode = patch.defaultMode;
  if (typeof patch?.autoOpenFolder === "boolean") s.autoOpenFolder = patch.autoOpenFolder;
  persist();
  return publicSettings();
}

export function setWorkspaceHistory(enabled) {
  if (typeof enabled !== "boolean") throw new Error("Choose whether Anyway remembers workspace history.");
  readSettings();
  const previous = cache;
  const wasLocked = lockedHistory;
  cache = { ...previous, rememberWorkspaceHistory: enabled };
  if (!enabled) eraseHistoryFromCache();
  try { persist(); } catch (error) {
    cache = previous;
    lockedHistory = wasLocked;
    throw error;
  }
  return publicSettings();
}

export function clearWorkspaceHistory() {
  readSettings();
  const previous = cache;
  const wasLocked = lockedHistory;
  cache = { ...previous };
  eraseHistoryFromCache();
  try { persist(); } catch (error) {
    cache = previous;
    lockedHistory = wasLocked;
    throw error;
  }
  return publicSettings();
}

function eraseHistoryFromCache() {
  delete cache.workspaceHistoryEnc;
  cache.recentFolders = [];
  cache.lastFolder = null;
  lockedHistory = false;
}

export function touchFolder(folder) {
  const s = readSettings();
  if (s.rememberWorkspaceHistory === false) return;
  const recent = [folder, ...(s.recentFolders ?? []).filter((f) => f !== folder)].slice(0, 8);
  s.recentFolders = recent;
  s.lastFolder = folder;
  try { persist(); } catch (error) {
    if (!(error instanceof CredentialStorageUnavailable)) throw error;
    // Keep working without saving this path unencrypted.
  }
}

export function publicSettings() {
  const s = readSettings();
  const provider = PROVIDERS.has(s.provider) ? s.provider : s.apiKeyEnc ? "gateway" : "ollama";
  const model =
    provider === "embedded" ? EMBEDDED_MODEL : typeof s.model === "string" && s.model
      ? s.model
      : provider === "gateway"
        ? "openai/gpt-5.3-codex"
        : "qwen2.5-coder:1.5b";
  return {
    apiKeySet: Boolean(s.apiKeyEnc),
    openrouterKeySet: Boolean(s.openrouterKeyEnc),
    provider,
    model,
    theme: THEMES.has(s.theme) ? s.theme : "light",
    ollamaUrl: typeof s.ollamaUrl === "string" && s.ollamaUrl ? s.ollamaUrl : DEFAULT_OLLAMA_URL,
    fontSize: Number.isFinite(s.fontSize) ? s.fontSize : 13,
    defaultMode: s.defaultMode === "Plan" ? "Plan" : "Agent",
    autoOpenFolder: s.rememberWorkspaceHistory !== false && s.autoOpenFolder !== false,
    rememberWorkspaceHistory: s.rememberWorkspaceHistory !== false,
    recentFolders: s.recentFolders ?? [],
    lastFolder: s.lastFolder ?? null,
    version: app.getVersion(),
  };
}
