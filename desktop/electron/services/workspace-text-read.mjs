import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";

function relativeInside(root, target) {
  const rel = path.relative(root, target);
  if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel))
    throw new Error("The navigation target is outside the open workspace.");
  return rel;
}

function samePath(left, right) {
  if (process.platform === "win32") return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

export async function readWorkspaceText(root, realRoot, target, max) {
  const rel = relativeInside(root, target);
  const expected = path.join(realRoot, rel);
  const real = await fs.realpath(target);
  if (!samePath(real, expected)) throw new Error("Navigation skips symlinks and junctions.");
  const guardedFlags = process.platform === "win32" ? 0 : (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await fs.open(real, constants.O_RDONLY | guardedFlags);
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > max) return null;
    const current = await fs.realpath(target);
    const atPath = await fs.lstat(current);
    if (!samePath(current, real) || !atPath.isFile() || atPath.dev !== before.dev || atPath.ino !== before.ino)
      throw new Error("The navigation target changed.");
    const buffer = Buffer.allocUnsafe(before.size + 1);
    let count = 0;
    while (count < buffer.length) {
      const { bytesRead } = await handle.read(buffer, count, buffer.length - count, count);
      if (!bytesRead) break;
      count += bytesRead;
    }
    const after = await handle.stat();
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs ||
        after.ctimeMs !== before.ctimeMs || buffer.subarray(0, count).includes(0)) return null;
    const content = buffer.subarray(0, count).toString("utf8");
    if (!Buffer.from(content).equals(buffer.subarray(0, count))) return null;
    return { content, mtimeMs: after.mtimeMs };
  } finally {
    await handle.close();
  }
}
