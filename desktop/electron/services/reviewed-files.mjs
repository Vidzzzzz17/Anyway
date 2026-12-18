import fs from "node:fs/promises";
import path from "node:path";

const MAX_REVIEW_BYTES = 2 * 1024 * 1024;
const sameIdentity = (left, right) => left.dev === right.dev && left.ino === right.ino;

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative !== "" && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative);
}

async function checkedPath(root, target) {
  if (!root || typeof target !== "string" || !path.isAbsolute(target) || !inside(root, target))
    throw new Error("The review target is outside the open workspace.");
  const realRoot = await fs.realpath(root);
  const realTarget = await fs.realpath(target);
  if (!inside(realRoot, realTarget))
    throw new Error("The review target resolves outside the open workspace.");
  return realTarget;
}

async function snapshot(handle) {
  const before = await handle.stat();
  if (!before.isFile()) throw new Error("The review target is not a file.");
  if (before.size > MAX_REVIEW_BYTES) throw new Error("The review target exceeds 2 MB.");
  const buffer = Buffer.alloc(before.size + 1);
  let read = 0;
  while (read < buffer.length) {
    const { bytesRead } = await handle.read(buffer, read, buffer.length - read, read);
    if (!bytesRead) break;
    read += bytesRead;
  }
  const after = await handle.stat();
  if (read !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs || after.size !== before.size)
    throw new Error("The file changed while it was being read.");
  const content = buffer.subarray(0, read).toString("utf8");
  if (content.includes("\0") || !Buffer.from(content).equals(buffer.subarray(0, read)))
    throw new Error("Only UTF-8 text can be reviewed.");
  return { content, mtimeMs: after.mtimeMs, ctimeMs: after.ctimeMs, dev: after.dev, ino: after.ino };
}

export async function captureReviewFile(root, target) {
  const handle = await fs.open(await checkedPath(root, target), "r");
  try {
    return await snapshot(handle);
  } finally {
    await handle.close();
  }
}

export function sameReviewFile(left, right) {
  return !!left && !!right && sameIdentity(left, right) &&
    left.mtimeMs === right.mtimeMs && left.ctimeMs === right.ctimeMs && left.content === right.content;
}

function changed(file) {
  return new Error("“" + path.basename(file) + "” changed or is missing. Refresh the file and generate a new proposal.");
}

async function verify(root, change, handle) {
  try {
    const current = await snapshot(handle);
    const atPath = await fs.stat(await checkedPath(root, change.path));
    if (!sameReviewFile(current, change.expected) || !sameIdentity(atPath, current) ||
        atPath.mtimeMs !== current.mtimeMs || atPath.ctimeMs !== current.ctimeMs) throw changed(change.path);
  } catch {
    throw changed(change.path);
  }
}

// Every target must match before any write; recheck each open handle immediately
// before updating it. "r+" neither creates a missing file nor follows a replacement
// name between the verified check and the write to the already-open handle.
export async function applyReviewedChanges(root, changes) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 6)
    throw new Error("A reviewed update must contain one to six files.");
  const seen = new Set();
  const identities = new Set();
  const pending = [];
  const written = [];
  try {
    for (const change of changes) {
      if (typeof change?.path !== "string" || typeof change.content !== "string" ||
          Buffer.byteLength(change.content) > MAX_REVIEW_BYTES || change.content.includes("\0") ||
          Buffer.from(change.content).toString("utf8") !== change.content ||
          !change.expected || typeof change.expected.content !== "string") throw new Error("Invalid reviewed update.");
      let real;
      try { real = await checkedPath(root, change.path); } catch { throw changed(change.path); }
      const key = process.platform === "win32" ? real.toLowerCase() : real;
      if (seen.has(key)) throw new Error("A reviewed update cannot contain the same file twice.");
      seen.add(key);
      let handle;
      try { handle = await fs.open(real, "r+"); } catch { throw changed(change.path); }
      pending.push({ change, handle });
      await verify(root, change, handle);
      const identity = `${change.expected.dev}:${change.expected.ino}`;
      if (change.expected.ino && identities.has(identity)) throw new Error("Two reviewed paths point to the same file.");
      if (change.expected.ino) identities.add(identity);
    }
    for (const { change, handle } of pending) {
      await verify(root, change, handle);
      const bytes = Buffer.from(change.content);
      let offset = 0;
      while (offset < bytes.length) {
        const { bytesWritten } = await handle.write(bytes, offset, bytes.length - offset, offset);
        if (!bytesWritten) throw new Error("The filesystem did not finish writing the file.");
        offset += bytesWritten;
      }
      await handle.truncate(bytes.length);
      await handle.sync();
      await handle.close();
      const after = await captureReviewFile(root, change.path);
      if (!sameIdentity(after, change.expected) || after.content !== change.content)
        throw new Error("Readback did not match the reviewed content.");
      written.push({ path: change.path, after });
    }
    return { written, failure: null };
  } catch (error) {
    return { written, failure: String(error?.message || error) };
  } finally {
    await Promise.allSettled(pending.map(({ handle }) => handle.close()));
  }
}

/** Manual save is based on the last saved buffer, not the current disk bytes.
 * Reuse reviewed-file checks to prevent stale edits and out-of-workspace writes.
 */
export async function saveEditorFile(root, file, content, savedContent, isCurrent = () => true) {
  if (typeof savedContent !== "string" || typeof content !== "string")
    throw new Error("A saved baseline is required.");
  const conflict = () => new Error("The file changed on disk or is missing. Your edits are still in the editor. Use Save As to keep a copy.");
  let before;
  try { before = await captureReviewFile(root, file); }
  catch { throw conflict(); }
  if (!isCurrent() || before.content !== savedContent) throw conflict();
  const result = await applyReviewedChanges(root, [{ path: file, content, expected: before }]);
  if (result.failure || result.written.length !== 1) {
    throw new Error((result.failure || "Save could not be verified.") + " Your edits remain in the editor. Use Save As to keep a copy.");
  }
  return { mtimeMs: result.written[0].after.mtimeMs };
}
