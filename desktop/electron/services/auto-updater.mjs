import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

export const UPDATE_REPO = "Vidzzzzz17/Anyway";
export const RELEASES_API_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases`;
export const MAX_DOWNLOAD_BYTES = 400 * 1024 * 1024;
const ALLOWED_HOSTS = new Set([
  "github.com",
  "api.github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

export function parseSemver(input) {
  const cleaned = String(input ?? "").trim().replace(/^.*?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/, "$1");
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
    raw: `${match[1]}.${match[2]}.${match[3]}${match[4] ? `-${match[4]}` : ""}`,
  };
}

export function isNewerVersion(currentVersion, candidateVersion) {
  const current = parseSemver(currentVersion);
  const candidate = parseSemver(candidateVersion);
  if (!current || !candidate) return false;
  if (candidate.major !== current.major) return candidate.major > current.major;
  if (candidate.minor !== current.minor) return candidate.minor > current.minor;
  if (candidate.patch !== current.patch) return candidate.patch > current.patch;
  if (current.prerelease && !candidate.prerelease) return true;
  if (!current.prerelease && candidate.prerelease) return false;
  if (current.prerelease && candidate.prerelease) {
    return candidate.prerelease.localeCompare(current.prerelease, "en", { numeric: true }) > 0;
  }
  return false;
}

export function isAllowedDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl));
    return parsed.protocol === "https:" && ALLOWED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function selectPlatformAsset(assets, platform = process.platform, arch = process.arch) {
  const list = Array.isArray(assets) ? assets : [];
  if (platform === "win32") {
    return (
      list.find((asset) => /^Anyway-Setup-.*x64\.exe$/i.test(asset?.name ?? "")) ??
      list.find((asset) => /\.exe$/i.test(asset?.name ?? "") && !/portable/i.test(asset?.name ?? "")) ??
      null
    );
  }
  if (platform === "darwin") {
    const archPattern = arch === "arm64" ? /arm64/i : /x64/i;
    return (
      list.find((asset) => /\.dmg$/i.test(asset?.name ?? "") && archPattern.test(asset?.name ?? "")) ??
      list.find((asset) => /\.dmg$/i.test(asset?.name ?? "")) ??
      null
    );
  }
  return null;
}

export function extractExpectedSha256(assetName, releaseBody = "", checksumText = "") {
  const hex = (value) => (value && /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : null);
  const escaped = String(assetName ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const sources = [String(checksumText ?? ""), String(releaseBody ?? "")];
  for (const source of sources) {
    if (!source) continue;
    if (escaped) {
      const lineBefore = source.match(new RegExp(`([0-9a-fA-F]{64})\\s+\\*?${escaped}`, "i"));
      if (lineBefore) return hex(lineBefore[1]);
      const lineAfter = source.match(new RegExp(`${escaped}[^\\n]{0,80}?([0-9a-fA-F]{64})`, "i"));
      if (lineAfter) return hex(lineAfter[1]);
    }
    const shaLine = source.match(/SHA-?256[:\s`]+([0-9a-fA-F]{64})/i);
    if (shaLine) return hex(shaLine[1]);
  }
  return null;
}

export async function sha256File(filePath) {
  const hash = createHash("sha256");
  const handle = await fs.open(filePath, "r");
  try {
    const buffer = Buffer.allocUnsafe(64 * 1024);
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    await handle.close();
  }
  return hash.digest("hex");
}

/**
 * Manages safe, review-first app updates backed by GitHub Releases.
 * Never downloads or installs silently; verifies HTTPS origin and SHA-256
 * when a digest is published.
 */
export class AutoUpdater {
  constructor({
    currentVersion,
    downloadDir,
    platform = process.platform,
    arch = process.arch,
    fetchImpl = fetch,
    launchInstaller = null,
  }) {
    this.currentVersion = String(currentVersion || "0.0.0");
    this.downloadDir = downloadDir;
    this.platform = platform;
    this.arch = arch;
    this.fetchImpl = fetchImpl;
    this.launchInstaller = launchInstaller;
    this.listeners = new Set();
    this.state = {
      status: "idle",
      currentVersion: this.currentVersion,
      latestVersion: null,
      releaseName: null,
      releaseUrl: null,
      notes: "",
      assetName: null,
      assetUrl: null,
      assetSize: null,
      expectedSha256: null,
      verifiedSha256: null,
      downloadedPath: null,
      progress: 0,
      checkedAt: null,
      message: null,
    };
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  snapshot() {
    return { ...this.state };
  }

  emit(patch) {
    this.state = { ...this.state, ...patch };
    const snap = this.snapshot();
    for (const listener of this.listeners) listener(snap);
    return snap;
  }

  async check({ includePrerelease = false } = {}) {
    if (this.state.status === "checking" || this.state.status === "downloading") {
      return this.snapshot();
    }
    this.emit({ status: "checking", message: "Checking GitHub Releases…", progress: 0 });
    try {
      const response = await this.fetchImpl(`${RELEASES_API_URL}?per_page=10`, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": `Anyway/${this.currentVersion}`,
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw new Error(`Could not check releases (HTTP ${response.status}).`);
      }
      const releases = await response.json();
      const candidates = (Array.isArray(releases) ? releases : []).filter(
        (release) => release && !release.draft && (includePrerelease || !release.prerelease),
      );
      const release = candidates[0];
      const checkedAt = new Date().toISOString();
      if (!release) {
        return this.emit({
          status: "up-to-date",
          checkedAt,
          message: `You are on Anyway ${this.currentVersion}. No published release found yet.`,
        });
      }
      const latestParsed = parseSemver(release.tag_name || release.name);
      const latestVersion = latestParsed?.raw ?? String(release.tag_name || release.name || "");
      const asset = selectPlatformAsset(release.assets, this.platform, this.arch);
      const newer = isNewerVersion(this.currentVersion, latestVersion);
      if (!newer) {
        return this.emit({
          status: "up-to-date",
          latestVersion,
          releaseName: release.name || latestVersion,
          releaseUrl: release.html_url || null,
          checkedAt,
          message: `Anyway ${this.currentVersion} is up to date.`,
        });
      }

      let checksumText = "";
      const checksumAsset = (release.assets ?? []).find((item) => /sha256|checksum/i.test(item?.name ?? ""));
      if (checksumAsset?.browser_download_url && isAllowedDownloadUrl(checksumAsset.browser_download_url)) {
        try {
          const sumRes = await this.fetchImpl(checksumAsset.browser_download_url, {
            headers: { "User-Agent": `Anyway/${this.currentVersion}` },
            signal: AbortSignal.timeout(10_000),
          });
          if (sumRes.ok) checksumText = (await sumRes.text()).slice(0, 16_384);
        } catch { /* optional checksum asset */ }
      }

      const expectedSha256 = asset
        ? extractExpectedSha256(asset.name, release.body ?? "", checksumText)
        : null;

      return this.emit({
        status: "available",
        latestVersion,
        releaseName: release.name || `Anyway ${latestVersion}`,
        releaseUrl: release.html_url || null,
        notes: String(release.body ?? "").slice(0, 4_000),
        assetName: asset?.name ?? null,
        assetUrl: asset?.browser_download_url ?? null,
        assetSize: typeof asset?.size === "number" ? asset.size : null,
        expectedSha256,
        verifiedSha256: null,
        downloadedPath: null,
        progress: 0,
        checkedAt,
        message: asset
          ? `Anyway ${latestVersion} is available${expectedSha256 ? " (SHA-256 verified release)" : " (no checksum listed)"}.`
          : `Anyway ${latestVersion} is available on GitHub.`,
      });
    } catch (error) {
      return this.emit({
        status: "error",
        checkedAt: new Date().toISOString(),
        message: String(error?.message ?? error ?? "Update check failed."),
      });
    }
  }

  async download() {
    const { status, assetUrl, assetName, expectedSha256 } = this.state;
    if (status !== "available" && status !== "error") return this.snapshot();
    if (!assetUrl || !assetName) {
      throw new Error("This release has no downloadable installer for your platform.");
    }
    if (!isAllowedDownloadUrl(assetUrl)) {
      throw new Error("Refusing to download an update from an untrusted host.");
    }
    if (!this.downloadDir) {
      throw new Error("No download directory configured for updates.");
    }

    const safeName = path.basename(assetName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const target = path.join(this.downloadDir, safeName);
    const temporary = `${target}.${process.pid}.tmp`;
    await fs.mkdir(this.downloadDir, { recursive: true });
    this.emit({ status: "downloading", progress: 0, message: `Downloading ${safeName}…` });

    try {
      const response = await this.fetchImpl(assetUrl, {
        headers: { "User-Agent": `Anyway/${this.currentVersion}` },
        signal: AbortSignal.timeout(180_000),
      });
      if (!response.ok || !response.body) {
        throw new Error(`Download failed (HTTP ${response.status}).`);
      }
      const total = Number(response.headers.get("content-length") || this.state.assetSize || 0);
      if (total > MAX_DOWNLOAD_BYTES) {
        throw new Error("Update installer exceeds the maximum allowed size.");
      }

      let received = 0;
      const hash = createHash("sha256");
      const nodeStream = Readable.fromWeb(response.body);
      nodeStream.on("data", (chunk) => {
        received += chunk.length;
        if (received > MAX_DOWNLOAD_BYTES) {
          nodeStream.destroy(new Error("Update installer exceeds the maximum allowed size."));
          return;
        }
        hash.update(chunk);
        if (total > 0) {
          const pct = Math.min(99, Math.round((received / total) * 100));
          if (pct !== this.state.progress) this.emit({ progress: pct });
        }
      });

      await pipeline(nodeStream, createWriteStream(temporary));
      const actualSha256 = hash.digest("hex");
      if (expectedSha256 && actualSha256 !== expectedSha256) {
        await fs.rm(temporary, { force: true });
        throw new Error("Downloaded installer failed SHA-256 verification and was deleted.");
      }

      await fs.rename(temporary, target);
      return this.emit({
        status: "downloaded",
        progress: 100,
        downloadedPath: target,
        verifiedSha256: actualSha256,
        message: expectedSha256
          ? `Downloaded and verified SHA-256 for ${safeName}. Ready to install.`
          : `Downloaded ${safeName}. Ready to install (no published checksum).`,
      });
    } catch (error) {
      await fs.rm(temporary, { force: true }).catch(() => {});
      return this.emit({
        status: "error",
        progress: 0,
        downloadedPath: null,
        verifiedSha256: null,
        message: String(error?.message ?? error ?? "Update download failed."),
      });
    }
  }

  async install() {
    if (this.state.status !== "downloaded" || !this.state.downloadedPath) {
      throw new Error("Download and verify the update before installing.");
    }
    if (typeof this.launchInstaller !== "function") {
      throw new Error("No installer launcher is configured.");
    }
    await this.launchInstaller(this.state.downloadedPath, this.platform);
    return { launched: true, path: this.state.downloadedPath };
  }
}
