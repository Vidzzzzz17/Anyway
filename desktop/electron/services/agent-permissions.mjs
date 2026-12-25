export const AGENT_PERMISSION_SCOPES = Object.freeze([
  "workspace.read",
  "workspace.write",
  "terminal.execute",
  "network.access",
  "git.write",
]);

const DEFAULT_DECISIONS = Object.freeze({
  "workspace.read": "allow",
  "workspace.write": "approval_required",
  "terminal.execute": "approval_required",
  "network.access": "approval_required",
  "git.write": "approval_required",
});

export const DEFAULT_AGENT_GRANTS = Object.freeze(["workspace.read"]);

export function evaluateAgentPermission(scope, grants = DEFAULT_AGENT_GRANTS) {
  if (!AGENT_PERMISSION_SCOPES.includes(scope)) {
    return { scope, decision: "deny", reason: "Unknown agent permission scope." };
  }
  if (Array.isArray(grants) && grants.includes(scope)) {
    return { scope, decision: "allow", reason: "Permission is explicitly granted for this task." };
  }
  const decision = DEFAULT_DECISIONS[scope];
  return {
    scope,
    decision,
    reason: decision === "allow"
      ? "Workspace inspection is allowed by the default read-only policy."
      : "This action requires an explicit user approval before execution.",
  };
}

export function assertAgentPermission(scope, grants = DEFAULT_AGENT_GRANTS) {
  const result = evaluateAgentPermission(scope, grants);
  if (result.decision !== "allow") {
    throw new Error(`Agent action blocked: ${scope} (${result.decision}). ${result.reason}`);
  }
  return result;
}
