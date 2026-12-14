import { randomUUID } from "node:crypto";
import { captureReviewFile, sameReviewFile } from "./reviewed-files.mjs";
import { literalMatcher } from "./search-matches.mjs";

export function createReplaceReview(currentWorkspace, search, applyReviewed) {
  let epoch = 0;
  let pending;
  async function collect(workspace, recipe, live) {
    const hits = await search(recipe.query, { ...recipe.options, allMatches: true }, live);
    if (!live()) throw new Error("Workspace changed. Preview again.");
    if (!hits.length) throw new Error("No matches in searchable saved files.");
    if (hits.length >= 150) throw new Error("150 or more matches. Narrow the search before replacing.");
    const grouped = new Map();
    for (const hit of hits) grouped.set(hit.path, (grouped.get(hit.path) ?? 0) + 1);
    if (grouped.size > 16) throw new Error("More than 16 files match. Narrow the search before replacing.");
    const files = [];
    let count = 0;
    for (const [fileName, expected] of grouped) {
      const before = await captureReviewFile(workspace.root, fileName);
      const matcher = literalMatcher(recipe.query, recipe.options);
      let seen = 0;
      let changed = 0;
      const content = before.content.replace(matcher, (match) => {
        seen++;
        if (match !== recipe.replacement) changed++;
        return recipe.replacement; // Do not interpret $&, $1, etc.
      });
      if (seen !== expected) throw new Error("Matches changed. Preview again.");
      if (changed) {
        count += changed;
        files.push({ fileName, before, content });
      }
    }
    if (!live()) throw new Error("Workspace changed. Preview again.");
    if (!files.length) throw new Error("The replacement would leave all files unchanged.");
    files.sort((a, b) => a.fileName.localeCompare(b.fileName));
    return { files, count };
  }
  return {
    async preview(request) {
      const id = ++epoch;
      pending = undefined;
      const workspace = currentWorkspace();
      const live = () => id === epoch && workspace === currentWorkspace();
      if (!workspace || !literalMatcher(request?.query) || typeof request?.replacement !== "string" ||
          request.replacement.length > 256 || /[\0\r\n]/.test(request.replacement))
        throw new Error("Enter a search and a single-line replacement (empty deletes matches).");
      const recipe = {
        query: request.query, replacement: request.replacement,
        options: { matchCase: request.options?.matchCase === true, wholeWord: request.options?.wholeWord === true },
      };
      const { files, count } = await collect(workspace, recipe, live);
      const replaceToken = randomUUID();
      pending = { workspace, files, recipe, replaceToken };
      return { files, replaceToken, model: "Local text search",
        summary: `Replace ${count} ${count === 1 ? "match" : "matches"} in ${files.length} ${files.length === 1 ? "file" : "files"}.`,
        plan: ["Review the diffs for the saved files found by Search. No AI or network is used."],
      };
    },
    async apply(token) {
      if (!pending || pending.replaceToken !== token) throw new Error("This Replace preview expired.");
      const review = pending;
      pending = undefined;
      const id = ++epoch;
      const live = () => id === epoch && review.workspace === currentWorkspace();
      if (!live()) throw new Error("Workspace changed. Preview again.");
      const { files } = await collect(review.workspace, review.recipe, live);
      if (files.length !== review.files.length || files.some((file, i) =>
        file.fileName !== review.files[i].fileName || file.content !== review.files[i].content ||
        !sameReviewFile(file.before, review.files[i].before))) throw new Error("Matches or files changed. Preview again.");
      if (!live()) throw new Error("Workspace changed. Preview again.");
      return applyReviewed(review.files.map(({ fileName, before, content }) => ({ path: fileName, expected: before, content })));
    },
  };
}
