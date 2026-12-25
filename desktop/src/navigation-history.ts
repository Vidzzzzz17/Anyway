export type EditorLocation = { path: string; line: number; column: number };
export type MoveDirection = "back" | "forward";
export type JumpHistory = { back: readonly EditorLocation[]; forward: readonly EditorLocation[] };
export const emptyHistory: JumpHistory = { back: [], forward: [] };

function same(a: EditorLocation | undefined, b: EditorLocation | undefined) {
  return !!a && !!b && a.path === b.path && a.line === b.line && a.column === b.column;
}
function push(stack: readonly EditorLocation[], point: EditorLocation | undefined) {
  return !point || same(stack.at(-1), point) ? stack : [...stack.slice(-59), point];
}

export function recordJump(history: JumpHistory, from: EditorLocation | undefined, to: EditorLocation): JumpHistory {
  if (!from || same(from, to)) return history;
  return { back: push(history.back, from), forward: [] };
}

export function moveInHistory(history: JumpHistory, direction: MoveDirection, current: EditorLocation | undefined) {
  const stack = history[direction];
  let i = stack.length - 1;
  while (i >= 0 && same(stack[i], current)) i--;
  if (i < 0) return undefined;
  const other = direction === "back" ? "forward" : "back";
  const next = { ...history, [direction]: stack.slice(0, i), [other]: push(history[other], current) };
  return { target: stack[i], next };
}
