import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { findSymbolLocations, readNavigationTarget, searchSymbols } from "../electron/services/symbol-navigation.mjs";
import { identifierAt } from "../src/symbol-target.ts";

const def = (all) => all.filter((r) => r.kind === "definition");
const refs = (all) => all.filter((r) => r.kind === "reference");

test("classifies exact JS/TS matches with one-based positions and skips comments and strings", () => {
  const code = [
    "/* token */ const unrelated = 'token';",
    "const token = 1;",
    "const tokenizer = 2, Token = 3;",
    "  console.log(token); // token",
    "const object = { token };",
    "type TokenType = typeof token;",
    "import { something as token } from './another-token';",
  ].join("\r\n");
  const locations = findSymbolLocations(code, "source.ts", "token");
  assert.deepEqual(def(locations).map(({ line, column }) => [line, column]), [[2, 7]]);
  assert.deepEqual(refs(locations).map(({ line }) => line), [4, 5, 6, 7]);
  assert.equal(findSymbolLocations(code, "source.txt", "token").length, 0);
  assert.equal(findSymbolLocations(code, "source.min.js", "token").length, 0);
});

test("supports TSX and JavaScript identifiers including dollar and Unicode", () => {
  const code = "function $Étiquette() {return null}\nconst x = <$Étiquette />;";
  assert.equal(def(findSymbolLocations(code, "page.tsx", "$Étiquette")).length, 1);
  assert.equal(refs(findSymbolLocations(code, "page.tsx", "$Étiquette")).length, 1);
  assert.equal(identifierAt("let $Étiquette = 1", 8), "$Étiquette");
  assert.equal(identifierAt("foo.bar", 5), "bar");
  assert.equal(identifierAt("foo bar", 3, " foo "), "foo");
  assert.equal(identifierAt("foo bar", 3, "foo bar"), null);
});

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "anyway-nav-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = path.join(dir, "repo");
  await mkdir(root);
  return { dir, root, workspace: { root, realRoot: await realpath(root) } };
}

test("scans workspace sources, respects unsaved active edits, skips vendor, and makes no writes", async (t) => {
  const { root, workspace } = await fixture(t);
  const source = path.join(root, "source.ts");
  await writeFile(source, "const look = 1;");
  await writeFile(path.join(root, "usage.tsx"), "const a = <div>{look}</div>;");
  await writeFile(path.join(root, "generated.gen.ts"), "const look = 2;");
  await mkdir(path.join(root, "node_modules"));
  await writeFile(path.join(root, "node_modules", "use.ts"), "const look = 3;");
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "use.js"), "const look = 4;");
  const found = await searchSymbols(workspace, { symbol:"look", activePath:source, buffer:"\n\nconst look = 9;" });
  assert.deepEqual(found.definitions.map(({ relative, line, column }) => [relative, line, column]), [["source.ts", 3, 7]]);
  assert.deepEqual(found.references.map(({relative}) => relative), ["usage.tsx"]);
  assert.equal(found.filesScanned, 2);
  assert.equal(await readFile(source, "utf8"), "const look = 1;");
  assert.equal((await readNavigationTarget(workspace, source)).content, "const look = 1;");
});

test("rejects external and linked paths, including if the chosen root was replaced", async (t) => {
  const { dir, root, workspace } = await fixture(t);
  const outside = path.join(dir, "outside");
  await mkdir(outside);
  const source = path.join(outside, "secret.ts");
  await writeFile(source, "const privateSymbol = 42;");
  const linked = path.join(root, "linked");
  try {
    await symlink(outside, linked, process.platform === "win32" ? "junction" : "dir");
  } catch (error) {
    if (error.code === "EPERM") return t.skip("Symlink creation not permitted");
    throw error;
  }
  assert.deepEqual((await searchSymbols(workspace, {symbol: "privateSymbol",activePath:source,buffer:"const privateSymbol = 4;"})).definitions, []);
  await assert.rejects(readNavigationTarget(workspace, source), /outside/);
  await assert.rejects(readNavigationTarget(workspace, path.join(linked, "secret.ts")), /symlinks/);
  await rename(root, path.join(dir, "repo-original"));
  await symlink(outside, root, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(searchSymbols(workspace, {symbol: "privateSymbol"}), /workspace path changed/i);
});

test("makes ambiguity explicit and marks a capped scan as partial", async (t) => {
  const { root, workspace } = await fixture(t);
  await writeFile(path.join(root, "a.ts"), "const twice = 1;");
  await writeFile(path.join(root, "b.ts"), "const twice = 2;");
  const result = await searchSymbols(workspace, {symbol:"twice"});
  assert.equal(result.definitions.length, 2);
  const limited = await searchSymbols(workspace, {symbol:"twice"}, undefined, {files:1});
  assert.equal(limited.filesScanned, 1);
  assert.equal(limited.limited, true);
  await assert.rejects(searchSymbols(workspace, {symbol:"twice"}, () => false), /superseded/i);
});
