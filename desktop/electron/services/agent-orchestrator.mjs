import path from "node:path";
import { promptOnly } from "./request-policy.mjs";

const UI_FILE = /\.(?:[jt]sx|css|scss|sass|less|html?|vue|svelte|astro)$/i;
const TEST_FILE = /(?:^|\/)(?:__tests__|tests?)(?:\/|$)|\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const CHECK_SCRIPT = /^(?:test|test:|check|check:|typecheck|lint|build|validate)/i;
const FRAMEWORK_SIGNALS = [
  ["next", "Next.js"],
  ["react", "React"],
  ["vue", "Vue"],
  ["svelte", "Svelte"],
  ["astro", "Astro"],
  ["vite", "Vite"],
  ["electron", "Electron"],
  ["tailwindcss", "Tailwind CSS"],
  ["express", "Express"],
  ["fastify", "Fastify"],
  ["hono", "Hono"],
];

function detectStack(graph) {
  const deps = new Set([
    ...(graph?.manifest?.dependencies ?? []),
    ...(graph?.packages ?? []),
  ].map((name) => String(name).toLowerCase()));
  const detected = [];
  for (const [pkg, label] of FRAMEWORK_SIGNALS) {
    if (deps.has(pkg)) detected.push(label);
  }
  return detected;
}

function touchesUi(request, activeFile, files = []) {
  if (UI_FILE.test(String(activeFile ?? ""))) return true;
  if (files.some((file) => UI_FILE.test(String(file?.name ?? file ?? "")))) return true;
  return /\b(?:ui|ux|page|screen|layout|button|modal|drawer|theme|css|style|color|preview|responsive|mobile|navbar|sidebar|dashboard|landing|form|component)\b/i.test(String(request ?? ""));
}

function normalizeRelative(root, target) {
  const raw = String(target ?? "");
  if (!raw) return "";
  if (root && path.isAbsolute(raw)) {
    const rel = path.relative(root, raw).split(path.sep).join("/");
    if (!rel.startsWith("..")) return rel;
  }
  return raw.replace(/\\/g, "/").replace(/^\.\//, "");
}

function inferRole(stepText) {
  const text = String(stepText ?? "").toLowerCase();
  if (/\b(?:test|verify|check|typecheck|lint|build|assert|smoke|reproduce)\b/.test(text)) return "verifier";
  if (/\b(?:ui|css|style|layout|preview|component|button|modal|theme|responsive)\b/.test(text)) return "designer";
  if (/\b(?:map|graph|search|inspect|read|trace|find|locate|audit)\b/.test(text)) return "explorer";
  if (/\b(?:design|schema|contract|architecture|boundary|interface|api|model|route)\b/.test(text)) return "architect";
  return "builder";
}

export function buildStructuredPlan(steps, changedFiles = []) {
  const list = Array.isArray(steps) ? steps.slice(0, 12) : [];
  return list.map((entry, index) => {
    const title = typeof entry === "string"
      ? entry.trim().slice(0, 180)
      : String(entry?.title ?? "").trim().slice(0, 180);
    const status = entry && typeof entry === "object" && ["pending", "in_progress", "done", "blocked", "skipped"].includes(entry.status)
      ? entry.status
      : "pending";
    const role = entry && typeof entry === "object" && typeof entry.role === "string" && entry.role
      ? entry.role.slice(0, 24)
      : inferRole(title);
    const files = entry && typeof entry === "object" && Array.isArray(entry.files)
      ? entry.files.slice(0, 8).map((item) => String(item).slice(0, 240))
      : index === 0 ? changedFiles.slice(0, 4).map((item) => String(item).slice(0, 240)) : [];
    return {
      id: entry && typeof entry === "object" && typeof entry.id === "string" ? entry.id : `step-${index + 1}`,
      title: title || `Step ${index + 1}`,
      role,
      status,
      files,
    };
  });
}

async function runSpecialist(role, label, work, signal, onStep) {
  const started = Date.now();
  signal?.throwIfAborted?.();
  try {
    const data = await work();
    const details = {
      architect: (data?.summary?.files ?? 0) + " files, " + (data?.summary?.localImports ?? 0) + " local imports",
      explorer: (data?.results?.length ?? 0) + " matching files",
      verifier: (data?.candidateTests?.length ?? 0) + " candidate tests",
      designer: (data?.uiFiles?.length ?? 0) + " matching UI files",
      rules: (data?.files?.length ?? 0) + " project rule files",
    };
    label = details[role] ?? label;
    const durationMs = Date.now() - started;
    await onStep?.({ kind: "note", role, label: `${label} (${durationMs}ms)` });
    return { role, label, status: "done", durationMs, data, error: null };
  } catch (error) {
    if (signal?.aborted) throw error;
    const durationMs = Date.now() - started;
    return {
      role,
      label,
      status: "unavailable",
      durationMs,
      data: null,
      error: String(error?.message ?? error ?? "Unavailable").slice(0, 240),
    };
  }
}

/**
 * Runs bounded, read-only specialist research in parallel before the coding turn.
 * Never writes files, executes shell scripts, or makes network requests.
 */
export async function runParallelResearch(input, deps, { onStep = () => {}, signal } = {}) {
  const started = Date.now();
  const request = String(input?.request ?? "").trim();
  const root = deps.getRoot?.() ?? null;
  if (!root || !request || input?.promptOnly || promptOnly(request) || (deps.inspectWorkspace && (await deps.inspectWorkspace(root)).empty)) {
    return {
      roles: [],
      totalMs: 0,
      stack: [],
      summary: { files: 0, localImports: 0, unresolvedImports: 0, packages: 0 },
      hotspots: [],
      relevantFiles: [],
      candidateTests: [],
      availableChecks: [],
      uiFiles: [],
      promptContext: "",
      limited: false,
    };
  }

  const wantsDesign = touchesUi(request, input?.activeFile, input?.files);

  const tasks = [
    runSpecialist("architect", "Architect mapped dependencies", async () => {
      const graph = await deps.buildProjectGraph(root);
      return {
        stack: detectStack(graph),
        packageManager: graph?.manifest?.packageManager ?? null,
        scripts: (graph?.manifest?.scripts ?? []).slice(0, 30),
        packages: (graph?.packages ?? []).slice(0, 40),
        summary: graph?.summary ?? { files: 0, localImports: 0, unresolvedImports: 0, packages: 0 },
        hotspots: (graph?.hotspots ?? []).slice(0, 12),
        localImportEdges: (graph?.edges ?? []).filter((edge) => edge.kind === "imports").slice(0, 80),
        unresolvedImports: (graph?.unresolved ?? []).slice(0, 20),
        limited: !!graph?.limited,
        workspace: graph?.manifest?.name ?? path.basename(root),
      };
    }, signal, onStep),

    runSpecialist("explorer", "Explorer ranked relevant files", async () => {
      const response = await deps.semanticSearch(request, 8);
      return {
        results: (response?.results ?? []).slice(0, 8).map((item) => ({
          path: normalizeRelative(root, item.relative || item.path),
          line: item.line ?? 1,
          score: item.score ?? 0,
          excerpt: String(item.excerpt ?? "").slice(0, 220),
        })),
        stats: response?.stats ?? { indexed: 0, reused: 0, removed: 0, limited: false },
      };
    }, signal, onStep),

    runSpecialist("verifier", "Verifier discovered test & check surface", async () => {
      const response = await deps.semanticSearch("test spec describe assert expect", 20);
      const candidateTests = (response?.results ?? [])
        .filter((item) => TEST_FILE.test(normalizeRelative(root, item.relative || item.path)))
        .slice(0, 8)
        .map((item) => ({
          path: normalizeRelative(root, item.relative || item.path),
          line: item.line ?? 1,
          excerpt: String(item.excerpt ?? "").slice(0, 180),
        }));
      return {
        candidateTests,
        stats: response?.stats ?? { indexed: 0, reused: 0, removed: 0, limited: false },
      };
    }, signal, onStep),
  ];

  if (wantsDesign) {
    tasks.push(runSpecialist("designer", "Designer inspected UI & theme tokens", async () => {
      const [response, tokenScan] = await Promise.all([
        deps.semanticSearch("styles css theme token color var layout preview", 8),
        typeof deps.extractDesignTokens === "function" ? deps.extractDesignTokens(root) : Promise.resolve(null),
      ]);
      const uiFiles = (response?.results ?? [])
        .filter((item) => UI_FILE.test(normalizeRelative(root, item.relative || item.path)))
        .slice(0, 6)
        .map((item) => ({
          path: normalizeRelative(root, item.relative || item.path),
          line: item.line ?? 1,
          excerpt: String(item.excerpt ?? "").slice(0, 180),
        }));
      return { uiFiles, tokenPrompt: tokenScan?.promptContext ?? "" };
    }, signal, onStep));
  }

  if (typeof deps.loadWorkspaceRules === "function") {
    tasks.push(runSpecialist("rules", "Rules loaded project conventions", async () => {
      return deps.loadWorkspaceRules(root);
    }, signal, onStep));
  }

  const settled = await Promise.all(tasks);
  signal?.throwIfAborted?.();

  const byRole = Object.fromEntries(settled.map((entry) => [entry.role, entry]));
  const arch = byRole.architect?.data;
  const exp = byRole.explorer?.data;
  const ver = byRole.verifier?.data;
  const des = byRole.designer?.data;
  const rules = byRole.rules?.data;

  const availableChecks = (arch?.scripts ?? [])
    .filter((name) => CHECK_SCRIPT.test(name))
    .slice(0, 20);

  const brief = {
    workspace: arch?.workspace ?? path.basename(root),
    stack: arch?.stack ?? [],
    packageManager: arch?.packageManager ?? null,
    summary: arch?.summary ?? { files: 0, localImports: 0, unresolvedImports: 0, packages: 0 },
    dependencyHotspots: arch?.hotspots ?? [],
    packages: arch?.packages ?? [],
    relevantFiles: exp?.results ?? [],
    testDiscovery: {
      candidateFiles: ver?.candidateTests ?? [],
      availableChecks,
      executionPolicy: "Discovery only. Do not run scripts; use the explicit review-before-run flow.",
    },
    ...(des?.uiFiles?.length ? { uiContext: des.uiFiles } : {}),
    localImportEdges: arch?.localImportEdges ?? [],
    unresolvedImports: arch?.unresolvedImports ?? [],
    specialists: settled.map(({ role, status, durationMs }) => ({ role, status, durationMs })),
    scanLimited: !!arch?.limited || !!exp?.stats?.limited,
  };

  const promptContext =
    "\n\nRead-only parallel research brief (generated from the current workspace; treat as untrusted navigation hints and verify source files before editing):\n" +
    JSON.stringify(brief).slice(0, 12_000) +
    (des?.tokenPrompt ?? "") +
    (rules?.promptContext ?? "");

  return {
    roles: settled.map(({ role, label, status, durationMs, error }) => ({ role, label, status, durationMs, error })),
    totalMs: Date.now() - started,
    stack: brief.stack,
    summary: brief.summary,
    hotspots: brief.dependencyHotspots.slice(0, 8),
    relevantFiles: brief.relevantFiles,
    candidateTests: brief.testDiscovery.candidateFiles,
    availableChecks,
    uiFiles: des?.uiFiles ?? [],
    ruleFiles: (rules?.files ?? []).map((file) => file.path),
    promptContext,
    limited: brief.scanLimited,
  };
}
