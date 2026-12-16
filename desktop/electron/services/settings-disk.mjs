import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export class CredentialStorageUnavailable extends Error {
  constructor() {
    super("Secure storage is unavailable. Anyway won’t save private settings without encryption.");
  }
}

export function canEncrypt(storage, platform = process.platform) {
  try {
    return storage.isEncryptionAvailable() &&
      (platform !== "linux" || !["basic_text", "unknown", undefined].includes(storage.getSelectedStorageBackend()));
  } catch {
    return false;
  }
}

export function encryptSetting(value, storage) {
  if (!canEncrypt(storage)) throw new CredentialStorageUnavailable();
  try {
    return storage.encryptString(value).toString("base64");
  } catch {
    throw new CredentialStorageUnavailable();
  }
}

export function decryptSetting(value, storage) {
  if (typeof value !== "string" || !value || !canEncrypt(storage)) throw new CredentialStorageUnavailable();
  return storage.decryptString(Buffer.from(value, "base64"));
}

function history({ recentFolders, lastFolder }) {
  return {
    recentFolders: Array.isArray(recentFolders) ? recentFolders.filter((f) => typeof f === "string").slice(0, 8) : [],
    lastFolder: typeof lastFolder === "string" ? lastFolder : null,
  };
}

export function unpackHistory(raw, storage) {
  if (!Object.hasOwn(raw, "workspaceHistoryEnc")) return { data: history(raw), locked: false };
  try {
    const value = JSON.parse(decryptSetting(raw.workspaceHistoryEnc, storage));
    if (!value || !Array.isArray(value.recentFolders)) throw new Error("Invalid saved workspace history.");
    return { data: history(value), locked: false };
  } catch {
    return { data: history({}), locked: true };
  }
}

export function packSettings(settings, storage, lockedHistory = false) {
  const { recentFolders, lastFolder, workspaceHistoryEnc, ...safe } = settings;
  const data = history({ recentFolders, lastFolder });
  if (safe.rememberWorkspaceHistory === false) return safe;
  if (lockedHistory) {
    // A transient OS error must not overwrite the existing encrypted history.
    safe.workspaceHistoryEnc = workspaceHistoryEnc;
  } else if (data.recentFolders.length || data.lastFolder) {
    safe.workspaceHistoryEnc = encryptSetting(JSON.stringify(data), storage);
  }
  return safe;
}

export function writeSettingsAtomically(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.settings-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { encoding: "utf8", mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } finally {
    try { fs.unlinkSync(tmp); } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
}
