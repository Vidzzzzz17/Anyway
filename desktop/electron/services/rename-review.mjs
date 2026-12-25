import { randomUUID } from "node:crypto";
import { captureReviewFile, sameReviewFile } from "./reviewed-files.mjs";
import { searchSymbols } from "./symbol-navigation.mjs";

export function createRenameReview(currentWorkspace, applyReviewed) {
  let pending;
  let epoch = 0;
  return {
    async preview(request) {
      pending = undefined;
      const workspace = currentWorkspace();
      const id = ++epoch;
      const live = () => workspace === currentWorkspace() && id === epoch;
      if (!workspace || !request || typeof request.newName !== "string" || typeof request.anchor !== "string")
        throw new Error("Open a workspace and restart Rename.");
      const recipe = {
        kind: "rename", symbol: request.symbol, activePath: request.activePath,
        line: request.line, column: request.column, anchor: request.anchor, newName: request.newName,
      };
      const result = await searchSymbols(workspace, recipe, live);
      const files = await Promise.all(result.files.map(async ({ fileName, original, content }) => {
        const before = await captureReviewFile(workspace.root, fileName);
        if (before.content !== original) throw new Error("A source file changed. Restart Rename.");
        return { fileName, content, before };
      }));
      if (!live()) throw new Error("The workspace or rename request changed.");
      const renameToken = randomUUID();
      pending = { workspace, scope: result.scope, recipe, files, renameToken };
      return {
        files, renameToken,
        summary: `Rename ${recipe.symbol} to ${recipe.newName} in ${files.length} ${files.length === 1 ? "file" : "files"}.`,
        plan: ["Review every affected workspace file before applying the rename."],
        model: "Local TypeScript compiler",
      };
    },
    async apply(token) {
      const review = pending;
      const id = ++epoch;
      pending = undefined;
      if (!review || review.renameToken !== token) throw new Error("This rename review expired. Restart Rename.");
      const live = () => review.workspace === currentWorkspace() && id === epoch;
      if (!live()) throw new Error("The workspace changed. Restart Rename.");
      const checked = await searchSymbols(review.workspace, review.recipe, live);
      if (checked.scope !== review.scope || checked.files.length !== review.files.length ||
          checked.files.some((file) => !review.files.some((initial) =>
            initial.fileName === file.fileName && initial.before.content === file.original &&
            initial.content === file.content))) throw new Error("The workspace changed. Restart Rename.");
      for (const file of review.files) {
        if (!sameReviewFile(file.before, await captureReviewFile(review.workspace.root, file.fileName)))
          throw new Error("A reviewed file changed. Restart Rename.");
      }
      if (!live()) throw new Error("The workspace changed. Restart Rename.");
      return applyReviewed(review.files.map(({ fileName, content, before }) => ({
        path: fileName, expected: before, content,
      })));
    },
  };
}
