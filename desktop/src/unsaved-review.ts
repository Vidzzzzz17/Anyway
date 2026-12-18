import { createTwoFilesPatch } from "diff";

export type UnsavedReview = { status: "unchanged" | "limit" } | { status: "ready"; patch: string };

// In-memory snapshots only; no disk reads, writes, model calls, or Git operations.
export function reviewUnsaved(saved: string, current: string): UnsavedReview {
  if (saved === current) return { status: "unchanged" };
  if (saved.length + current.length > 128 * 1024) return { status: "limit" };
  const lines = (text: string) => text.split(/\r\n|[\r\n]/).length;
  if (lines(saved) + lines(current) > 6000) return { status: "limit" };
  const patch = createTwoFilesPatch("saved buffer", "current editor", saved, current,
    "last saved", "unsaved snapshot", { context: 3, maxEditLength: 2000, timeout: 250 });
  return typeof patch === "string" && patch.length <= 256 * 1024 ? { status: "ready", patch } : { status: "limit" };
}
