import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createGitService } from "../electron/services/git.mjs";

const cli = (root, ...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", windowsHide: true });
async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "anyway-source-control-"));
  const root = await fs.realpath(dir);
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  cli(root, "init", "-q", "-b", "work");
  cli(root, "config", "user.name", "Anyway fixture");
  cli(root, "config", "user.email", "fixture@example.invalid");
  cli(root, "config", "commit.gpgSign", "false");
  const ws = { root };
  return { root, service: createGitService(() => ws), file: name => path.join(root, name) };
}

test("commit uses the staged snapshot, not working changes or nearby untracked files", async t => {
  const { root, service, file } = await fixture(t);
  await fs.writeFile(file("two words.txt"), "one\n");
  await fs.writeFile(file("unrelated.txt"), "leave out\n");
  await assert.rejects(service.commit("Never auto-stage"), /Stage at least one/);
  await service.stage([file("two words.txt")]);
  await fs.writeFile(file("two words.txt"), "two\n");
  const state = await service.status();
  assert.equal(state.atRoot, true);
  assert.equal(state.branch, "work");
  const item = state.files.find(f => f.relative === "two words.txt");
  assert.equal(item.staged, true);
  assert.equal(item.working, "M");
  assert.match((await service.diff(item.path, true)).diff, /\+one/);
  assert.match((await service.diff(item.path)).diff, /\+two/);
  await service.commit("Commit staged content");
  assert.equal(cli(root, "ls-tree", "-r", "--name-only", "HEAD").trim(), "two words.txt");
  assert.equal(cli(root, "show", "HEAD:two words.txt").trim(), "one");
  assert.equal(await fs.readFile(item.path, "utf8"), "two\n");
  assert.equal((await service.status()).files.find(f => f.relative === "unrelated.txt").untracked, true);
});

test("unstage before first commit preserves worktree bytes", async t => {
  const { root, service, file } = await fixture(t);
  await fs.writeFile(file("first.txt"), "stage me");
  await service.stage([file("first.txt")]);
  await fs.writeFile(file("first.txt"), "keep current copy");
  await service.unstage(file("first.txt"));
  assert.equal(cli(root, "ls-files"), "");
  assert.equal(await fs.readFile(file("first.txt"), "utf8"), "keep current copy");
});

test("unstage after an initial commit leaves the edit in the worktree", async t => {
  const { root, service, file } = await fixture(t);
  await fs.writeFile(file("tracked.txt"), "first");
  await service.stage([file("tracked.txt")]);
  await service.commit("Initial");
  await fs.writeFile(file("tracked.txt"), "updated");
  await service.stage([file("tracked.txt")]);
  await service.unstage(file("tracked.txt"));
  assert.equal(cli(root, "diff", "--cached", "--name-only"), "");
  assert.equal(cli(root, "diff", "--name-only").trim(), "tracked.txt");
});

test("subfolder cannot commit sibling changes; outside paths are rejected", async t => {
  const { root, service, file } = await fixture(t);
  await fs.mkdir(file("subfolder"));
  await fs.writeFile(file("first.txt"), "keep");
  await service.stage([file("first.txt")]);
  const ws = { root: file("subfolder") };
  const nested = createGitService(() => ws);
  assert.equal((await nested.status()).atRoot, false);
  await assert.rejects(nested.commit("No sibling commit"), /repository root/);
  await assert.rejects(nested.stage([file("first.txt")]), /Select a workspace file/);
  await assert.rejects(nested.diff(file("first.txt")), /Select a workspace file/);
});

function transport(root, initialRemote = "https://github.com/fixture/demo.git") {
  let sha = "1".repeat(40);
  let url = initialRemote;
  let branch = "refs/heads/work";
  const sent = [];
  const ws = { root };
  const service = createGitService(() => ws, async args => {
    if (args.includes("--show-toplevel")) return { stdout: root + "\n" };
    if (args[0] === "symbolic-ref") return { stdout: branch + "\n" };
    if (args[0] === "rev-parse") return { stdout: sha + "\n" };
    if (args[0] === "remote") return { stdout: url + "\n" };
    if (args[0] === "config") return { stdout: "" };
    if (args.includes("push")) sent.push(args);
    else assert.fail("Unexpected Git call: " + args.join(" "));
    return { stdout: "" };
  });
  return { service, sent, setSha: value => { sha = value; }, setUrl: value => { url = value; }, setBranch: value => { branch = value; } };
}

test("cancel sends nothing; approval pushes only the confirmed commit to one branch", async t => {
  const { root } = await fixture(t);
  const { service, sent } = transport(root);
  assert.deepEqual(await service.push(async () => false), { pushed: false });
  assert.equal(sent.length, 0);
  assert.deepEqual(await service.push(async plan => {
    assert.deepEqual(plan, { branch: "work", sha: "1".repeat(40), url: "https://github.com/fixture/demo.git" });
    return true;
  }), { pushed: true, branch: "work" });
  assert.deepEqual(sent, [["-c", "http.followRedirects=false", "push", "--porcelain", "--no-follow-tags",
    "--recurse-submodules=no", "--", "https://github.com/fixture/demo.git", "1".repeat(40) + ":refs/heads/work"]]);
});

test("stale push plans, embedded credentials, and multiple remotes never reach push", async t => {
  const { root } = await fixture(t);
  const changed = transport(root);
  await assert.rejects(changed.service.push(async () => { changed.setSha("2".repeat(40)); return true; }), /changed/);
  await assert.rejects(changed.service.push(async () => { changed.setBranch("refs/heads/other"); return true; }), /changed/);
  await assert.rejects(changed.service.push(async () => { changed.setUrl("https://github.com/fixture/new"); return true; }), /changed/);
  assert.equal(changed.sent.length, 0);
  for (const bad of ["https://token@github.com/fixture/demo.git", "https://github.com/fixture/demo\nhttps://github.com/fixture/second", "git@github.com:fixture/demo", "file:///tmp/repo"]) {
    const { service, sent } = transport(root, bad);
    await assert.rejects(service.push(async () => assert.fail("No approval for unsupported remote")), /requires one HTTPS/);
    assert.equal(sent.length, 0);
  }
});

test("actual Git accepts the pinned push refspec; a matching URL rewrite blocks before confirmation", async t => {
  const { root, file } = await fixture(t);
  const bare = file("target.git");
  cli(root, "init", "--bare", "-q", bare);
  await fs.writeFile(file("selected.txt"), "send this");
  cli(root, "add", "selected.txt");
  cli(root, "commit", "-qm", "fixture");
  cli(root, "tag", "do-not-send");
  await fs.writeFile(file("uncommitted.txt"), "never send this");
  const sha = cli(root, "rev-parse", "HEAD").trim();
  const canonical = "https://github.com/fixture/example";
  cli(root, "remote", "add", "origin", canonical);
  // Translate only the final push URL to a local bare repo; all Git plumbing is real.
  const ws = { root };
  const service = createGitService(() => ws, async (args, cwd, push) => {
    try {
      return { stdout: execFileSync("git", args.map(arg => push && arg === canonical ? bare : arg),
        { cwd, encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }) };
    } catch (error) { if (error.status !== undefined) error.code = error.status; throw error; }
  });
  await service.push(async plan => {
    assert.deepEqual(plan, { branch: "work", sha, url: canonical });
    return true;
  });
  assert.equal(cli(bare, "rev-parse", "refs/heads/work").trim(), sha);
  assert.equal(cli(bare, "ls-tree", "--name-only", "refs/heads/work").trim(), "selected.txt");
  assert.equal(cli(bare, "tag"), "");
  cli(root, "config", "remote.origin.pushurl", canonical);
  cli(root, "config", "url.file:///wrong/.pushInsteadOf", "https://github.com/");
  await assert.rejects(service.push(() => assert.fail("A rewrite must not ask for approval.")), /rewriting/);
});

test("create local branch from HEAD preserves dirty file, stage and current branch", async t => {
  const { root, service, file } = await fixture(t);
  await assert.rejects(service.createBranch("feature/first"), /Commit at least one/);
  await fs.writeFile(file("tracked.txt"), "base");
  await service.stage([file("tracked.txt")]); await service.commit("Initial");
  const sha = cli(root, "rev-parse", "HEAD").trim();
  await fs.writeFile(file("tracked.txt"), "edited");
  await service.stage([file("tracked.txt")]);
  await fs.writeFile(file("tracked.txt"), "working");
  assert.deepEqual(await service.createBranch("feature/editor"), { name: "feature/editor", sha });
  assert.equal(cli(root, "branch", "--show-current").trim(), "work");
  assert.equal(cli(root, "rev-parse", "feature/editor").trim(), sha);
  assert.equal(cli(root, "show", ":tracked.txt"), "edited");
  assert.equal(await fs.readFile(file("tracked.txt"), "utf8"), "working");
  assert.ok((await service.status()).branches.includes("feature/editor"));
  await assert.rejects(service.createBranch("feature/editor"));
  await assert.rejects(service.createBranch("--force"), /Enter a branch name/);
  await assert.rejects(service.createBranch("a..b"));
});
