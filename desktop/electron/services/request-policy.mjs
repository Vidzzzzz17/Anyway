// Used by both the composer and the main process, before any context is gathered.
export function promptOnly(request) {
  const text = String(request).replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  return /\b(?:do not|don't|dont|never|without|avoid|no)\s+(?:(?:ever|please|first|actually|even)\s+)?(?:read|open|access|scan|inspect|search|index|analy[sz]|look at|use|send|share|load|include|examin)\w*\b[^.!?;\n]{0,90}\b(?:files?|folders?|repo(?:sitory)?|workspace|project|codebase|source|context|disk|tabs?)\b/i.test(text)
    || /\b(?:no (?:file|workspace|project) (?:access|context|reads?)|prompt[- ]only)\b/i.test(text);
}

export function literalFile(request) {
  const match = /^(?:please\s+)?create\s+(?:a\s+)?(?:file\s+(?:named\s+)?)?["'`]?([\w/-]+(?:\.[\w-]+)+)["'`]?\s+containing\s+(?:"([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`|([\w-]+))$/i.exec(request.trim());
  return match ? { fileName: match[1], content: match[2] ?? match[3] ?? match[4] ?? match[5] } : null;
}

export function requestPolicy(request, mode, privateMode = false) {
  const isolated = privateMode || promptOnly(request);
  const readOnly = isolated || mode === "Plan" ||
    /\b(?:do not|don['’]?t|never|without)\s+(?:chang|modif|edit|writ|creat|touch|delet)\w*\b[^.!?\n]{0,48}\b(?:files?|disk|workspace|code|project|anything)\b/i.test(request);
  return { isolated, readOnly, literal: readOnly ? null : literalFile(request) };
}
export function scopeRequest(payload) {
  const policy = requestPolicy(payload.request, payload.mode, payload.promptOnly);
  if (payload.focused && policy.readOnly)
    throw new Error("Use Plan for a read-only request. Focused edits need the selected file.");
  const omitContext = policy.isolated || !!policy.literal;
  return {
    ...payload,
    mode: policy.readOnly ? "Plan" : payload.mode,
    promptOnly: policy.isolated,
    queueId: policy.readOnly || payload.focused ? undefined : payload.queueId,
    ...(omitContext ? { activeFile: "", files: [], research: "", history: [], completedRoles: [] } : {}),
  };
}
