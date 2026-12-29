import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { extractDesignTokens } from "./ui-tokens.mjs";

test("extracts CSS custom property tokens and detects dark theme", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-tokens-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.writeFile(
    path.join(dir, "styles.css"),
    ":root {\n  --bg: #ffffff;\n  --accent: #3b6df6;\n  --radius: 8px;\n}\n:root[data-theme=\"dark\"] {\n  --bg: #111111;\n}\n",
    "utf8",
  );
  const result = await extractDesignTokens(dir);
  assert.equal(result.hasDarkTheme, true);
  assert.ok(result.colors.some((t) => t.name === "--accent" && t.value === "#3b6df6"));
  assert.match(result.promptContext, /--accent: #3b6df6/);
});
