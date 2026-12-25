import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_PERMISSION_SCOPES,
  DEFAULT_AGENT_GRANTS,
  assertAgentPermission,
  evaluateAgentPermission,
} from "./agent-permissions.mjs";

test("default policy permits workspace inspection only", () => {
  assert.deepEqual(DEFAULT_AGENT_GRANTS, ["workspace.read"]);
  assert.equal(evaluateAgentPermission("workspace.read").decision, "allow");
  for (const scope of ["workspace.write", "terminal.execute", "network.access", "git.write"]) {
    assert.equal(evaluateAgentPermission(scope).decision, "approval_required");
  }
});

test("explicit task grants allow only the named scope", () => {
  assert.equal(evaluateAgentPermission("terminal.execute", ["workspace.read", "terminal.execute"]).decision, "allow");
  assert.equal(evaluateAgentPermission("git.write", ["workspace.read", "terminal.execute"]).decision, "approval_required");
});

test("unknown scopes are denied and cannot be asserted", () => {
  assert.equal(evaluateAgentPermission("system.admin").decision, "deny");
  assert.throws(() => assertAgentPermission("terminal.execute"), /approval_required/);
  assert.equal(AGENT_PERMISSION_SCOPES.length, 5);
});
