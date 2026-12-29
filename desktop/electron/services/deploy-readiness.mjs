import fs from "node:fs/promises";
import path from "node:path";

async function exists(target) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Performs a read-only deployment readiness audit for the open workspace.
 * Never reads or prints secret values from .env files, and never deploys.
 */
export async function checkDeployReadiness(workspace) {
  if (!workspace || typeof workspace !== "string" || !path.isAbsolute(workspace)) {
    throw new Error("Open a local workspace folder first.");
  }

  const root = await fs.realpath(workspace);
  const checks = [];
  const targets = [];
  let framework = "static";
  let hasBuildScript = false;

  const pkgPath = path.join(root, "package.json");
  if (await exists(pkgPath)) {
    try {
      const pkg = JSON.parse(await fs.readFile(pkgPath, "utf8"));
      const scripts = pkg.scripts ?? {};
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      hasBuildScript = typeof scripts.build === "string" && scripts.build.trim().length > 0;
      if (deps.next) framework = "Next.js";
      else if (deps.astro) framework = "Astro";
      else if (deps.nuxt) framework = "Nuxt";
      else if (deps["@sveltejs/kit"]) framework = "SvelteKit";
      else if (deps.vite && deps.react) framework = "Vite + React";
      else if (deps.vite) framework = "Vite";
      else if (deps.electron) framework = "Electron";
      else framework = "Node.js";

      checks.push({
        id: "build-script",
        label: "Build script declared",
        status: hasBuildScript ? "pass" : "warn",
        detail: hasBuildScript ? `Found scripts.build: ${scripts.build}` : "Add a scripts.build command before deploying.",
      });
      checks.push({
        id: "typecheck-script",
        label: "Typecheck script",
        status: typeof scripts.typecheck === "string" ? "pass" : "info",
        detail: typeof scripts.typecheck === "string" ? "Ready for reviewed typecheck." : "Optional: add a typecheck script for safer deploys.",
      });
      checks.push({
        id: "test-script",
        label: "Test script",
        status: typeof scripts.test === "string" ? "pass" : "warn",
        detail: typeof scripts.test === "string" ? "Ready for reviewed test run." : "Add automated tests before shipping to production.",
      });
    } catch {
      checks.push({ id: "package-json", label: "Valid package.json", status: "fail", detail: "package.json could not be parsed as JSON." });
    }
  } else if (await exists(path.join(root, "index.html"))) {
    checks.push({ id: "static-entry", label: "Static entry point", status: "pass", detail: "Found index.html for static hosting." });
  } else {
    checks.push({ id: "entry", label: "App entry point", status: "warn", detail: "No package.json or index.html found at workspace root." });
  }

  // Check .env presence vs .gitignore coverage (NEVER read .env contents).
  const entries = await fs.readdir(root).catch(() => []);
  const envFiles = entries.filter((name) => /^\.env(?:\..+)?$/i.test(name) && !/\.example$|\.sample$|\.template$/i.test(name));
  const gitignorePath = path.join(root, ".gitignore");
  const gitignore = (await exists(gitignorePath)) ? await fs.readFile(gitignorePath, "utf8").catch(() => "") : "";
  const ignoresEnv = /^\s*\.env(?:\*|\.\*)?\s*$/m.test(gitignore);
  checks.push({
    id: "env-safety",
    label: "Environment secret hygiene",
    status: envFiles.length > 0 && !ignoresEnv ? "fail" : "pass",
    detail: envFiles.length > 0
      ? ignoresEnv
        ? `Detected ${envFiles.length} local env file(s); .gitignore ignores .env.`
        : `Detected ${envFiles.length} local env file(s) and .gitignore does not clearly ignore .env.`
      : "No local .env files found at workspace root.",
  });

  // Detect configured deployment providers.
  if (await exists(path.join(root, "vercel.json"))) targets.push({ id: "vercel", name: "Vercel", config: "vercel.json", command: "npx vercel --prod" });
  if (await exists(path.join(root, "netlify.toml"))) targets.push({ id: "netlify", name: "Netlify", config: "netlify.toml", command: "npx netlify deploy --prod" });
  if ((await exists(path.join(root, "wrangler.jsonc"))) || (await exists(path.join(root, "wrangler.toml")))) {
    targets.push({ id: "cloudflare", name: "Cloudflare", config: "wrangler config", command: "npx wrangler deploy" });
  }
  if (!targets.length) {
    targets.push(
      { id: "vercel", name: "Vercel", config: "zero-config", command: "npx vercel" },
      { id: "netlify", name: "Netlify", config: "zero-config", command: "npx netlify deploy" },
      { id: "cloudflare", name: "Cloudflare Pages", config: "zero-config", command: "npx wrangler pages deploy dist" },
    );
  }

  const ready = checks.every((check) => check.status !== "fail");
  return {
    framework,
    hasBuildScript,
    ready,
    checks,
    targets,
    safetyNote: "Read-only audit. Anyway does not deploy, upload secrets, or trigger billing actions.",
  };
}
