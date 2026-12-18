import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { canEncrypt, packSettings, unpackHistory, writeSettingsAtomically } from "../electron/services/settings-disk.mjs";

function fixture() {
  // Test double for the OS credential store, not an encryption implementation.
  let id = 0;
  const values = new Map();
  return {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    encryptString(value) {
      const token = `fixture-token-${++id}`;
      values.set(token, value);
      return Buffer.from(token);
    },
    decryptString(bytes) {
      if (!values.has(bytes.toString())) throw new Error("Cannot decrypt");
      return values.get(bytes.toString());
    },
  };
}
const folder = "C:\\Projects\\PrivateDemo";
const old = { theme: "dark", apiKeyEnc: "previous-key-blob", lastFolder: folder, recentFolders: [folder] };

test("legacy paths and new workspace history round-trip only as ciphertext", () => {
  const os = fixture();
  const { data, locked } = unpackHistory(old, os);
  assert.equal(locked, false);
  const disk = packSettings({ ...old, ...data }, os);
  assert.equal(disk.theme, "dark");
  assert.equal(disk.apiKeyEnc, old.apiKeyEnc);
  assert.equal(typeof disk.workspaceHistoryEnc, "string");
  assert.equal(Object.hasOwn(disk, "lastFolder"), false);
  assert.equal(Object.hasOwn(disk, "recentFolders"), false);
  assert.equal(JSON.stringify(disk).includes("PrivateDemo"), false);
  assert.deepEqual(unpackHistory(disk, os), { data, locked: false });
});

test("unavailable encryption refuses to write paths and excludes Linux's weak fallback", () => {
  const os = fixture();
  assert.equal(canEncrypt({ ...os, getSelectedStorageBackend: () => "basic_text" }, "linux"), false);
  assert.equal(canEncrypt({ ...os, getSelectedStorageBackend: () => "unknown" }, "linux"), false);
  assert.throws(() => packSettings(old, { ...os, isEncryptionAvailable: () => false }), /Secure storage is unavailable/);
  assert.throws(() => packSettings(old, { ...os, encryptString: () => { throw new Error("locked"); } }), /Secure storage is unavailable/);
});

test("a locked encrypted history is not erased or replaced by an in-session path", () => {
  const os = fixture();
  const disk = packSettings(old, os);
  const unavailable = fixture();
  const result = unpackHistory(disk, unavailable);
  assert.equal(result.locked, true);
  assert.deepEqual(result.data, { recentFolders: [], lastFolder: null });
  assert.equal(packSettings({ ...disk, lastFolder: "Other project" }, unavailable, true).workspaceHistoryEnc,
    disk.workspaceHistoryEnc);
});

test("settings migration replaces the old file without a plaintext backup", (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), "anyway-settings-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "settings.json");
  writeFileSync(file, JSON.stringify(old));
  const os = fixture();
  writeSettingsAtomically(file, packSettings(old, os));
  const disk = readFileSync(file, "utf8");
  assert.equal(disk.includes("PrivateDemo"), false);
  assert.equal(unpackHistory(JSON.parse(disk), os).data.lastFolder, folder);
  assert.deepEqual(readdirSync(dir), ["settings.json"]);
});

test("turning off workspace history omits even a previously locked encrypted history", () => {
  const saved = { ...old, workspaceHistoryEnc: "saved-opaque-ciphertext", rememberWorkspaceHistory: false };
  const outgoing = packSettings(saved, { isEncryptionAvailable: () => false }, true);
  assert.deepEqual(outgoing, { theme: "dark", apiKeyEnc: "previous-key-blob", rememberWorkspaceHistory: false });
});
