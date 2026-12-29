import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  AutoUpdater,
  extractExpectedSha256,
  isAllowedDownloadUrl,
  isNewerVersion,
  selectPlatformAsset,
} from "./auto-updater.mjs";

test("compares semver versions and release tags accurately", () => {
  assert.equal(isNewerVersion("0.1.2", "v0.1.3"), true);
  assert.equal(isNewerVersion("0.1.2", "windows-preview-0.2.0"), true);
  assert.equal(isNewerVersion("0.1.2", "v0.1.2"), false);
  assert.equal(isNewerVersion("0.2.0", "v0.1.9"), false);
  assert.equal(isNewerVersion("0.1.2-beta.1", "0.1.2"), true);
});

test("restricts update downloads to trusted HTTPS GitHub hosts", () => {
  assert.equal(isAllowedDownloadUrl("https://github.com/Vidzzzzz17/Anyway/releases/download/v0.2.0/Anyway-Setup-0.2.0-x64.exe"), true);
  assert.equal(isAllowedDownloadUrl("https://objects.githubusercontent.com/abc/installer.exe"), true);
  assert.equal(isAllowedDownloadUrl("http://github.com/insecure.exe"), false);
  assert.equal(isAllowedDownloadUrl("https://evil.example.com/installer.exe"), false);
});

test("selects platform installer assets and extracts SHA-256 digests", () => {
  const assets = [
    { name: "Anyway-Portable-0.2.0-x64.exe", browser_download_url: "https://github.com/p.exe" },
    { name: "Anyway-Setup-0.2.0-x64.exe", browser_download_url: "https://github.com/s.exe" },
    { name: "Anyway-0.2.0-arm64.dmg", browser_download_url: "https://github.com/a.dmg" },
  ];
  assert.equal(selectPlatformAsset(assets, "win32", "x64").name, "Anyway-Setup-0.2.0-x64.exe");
  assert.equal(selectPlatformAsset(assets, "darwin", "arm64").name, "Anyway-0.2.0-arm64.dmg");

  const digest = "a".repeat(64);
  assert.equal(
    extractExpectedSha256("Anyway-Setup-0.2.0-x64.exe", "", `${digest}  Anyway-Setup-0.2.0-x64.exe`),
    digest,
  );
});

test("checks, downloads, verifies SHA-256, and rejects tampered binaries", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-updater-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  const bytes = Buffer.from("verified-installer-payload");
  const digest = createHash("sha256").update(bytes).digest("hex");
  const assetUrl = "https://github.com/Vidzzzzz17/Anyway/releases/download/v0.2.0/Anyway-Setup-0.2.0-x64.exe";

  let launched = null;
  const updater = new AutoUpdater({
    currentVersion: "0.1.2",
    downloadDir: dir,
    platform: "win32",
    arch: "x64",
    fetchImpl: async (url) => {
      if (String(url).includes("/releases?")) {
        return new Response(JSON.stringify([{
          tag_name: "v0.2.0",
          name: "Anyway 0.2.0",
          html_url: "https://github.com/Vidzzzzz17/Anyway/releases/tag/v0.2.0",
          body: `SHA-256: \`${digest}\``,
          draft: false,
          prerelease: false,
          assets: [{ name: "Anyway-Setup-0.2.0-x64.exe", browser_download_url: assetUrl, size: bytes.length }],
        }]), { status: 200 });
      }
      return new Response(bytes, { status: 200, headers: { "content-length": String(bytes.length) } });
    },
    launchInstaller: async (filePath) => { launched = filePath; },
  });

  const checked = await updater.check();
  assert.equal(checked.status, "available");
  assert.equal(checked.expectedSha256, digest);

  const downloaded = await updater.download();
  assert.equal(downloaded.status, "downloaded");
  assert.equal(downloaded.verifiedSha256, digest);

  await updater.install();
  assert.equal(launched, downloaded.downloadedPath);

  // Tampered download must be rejected and removed.
  const tampered = new AutoUpdater({
    currentVersion: "0.1.2",
    downloadDir: dir,
    platform: "win32",
    arch: "x64",
    fetchImpl: async (url) => {
      if (String(url).includes("/releases?")) {
        return new Response(JSON.stringify([{
          tag_name: "v0.3.0",
          body: `SHA-256: ${"b".repeat(64)}`,
          draft: false,
          prerelease: false,
          assets: [{ name: "Anyway-Setup-0.3.0-x64.exe", browser_download_url: assetUrl, size: bytes.length }],
        }]), { status: 200 });
      }
      return new Response(bytes, { status: 200 });
    },
  });
  await tampered.check();
  const failed = await tampered.download();
  assert.equal(failed.status, "error");
  assert.match(failed.message, /SHA-256 verification/);
});
