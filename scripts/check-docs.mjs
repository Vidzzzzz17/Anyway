import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve, relative } from "node:path";

const root = process.cwd();
const docs = [
  ...readdirSync(root).filter((file) => file.endsWith(".md")),
  ...readdirSync(resolve(root, "docs")).filter((file) => file.endsWith(".md")).map((file) => "docs/" + file),
];
const required = ["README.md", "LICENSE", "NOTICE", "SECURITY.md", "CONTRIBUTING.md",
  "CODE_OF_CONDUCT.md", "SUPPORT.md", "GOVERNANCE.md", "CHANGELOG.md",
  "docs/index.md", "docs/releases.md", ".github/CODEOWNERS", ".github/ISSUE_TEMPLATE/config.yml"];
const failures = required.filter((path) => !existsSync(resolve(root, path))).map((path) => "Missing required file: " + path);

let checked = 0;
for (const file of docs) {
  const content = readFileSync(resolve(root, file), "utf8");
  // Local Markdown links and HTML image/link paths; external URLs are excluded.
  const matches = [
    ...Array.from(content.matchAll(/\]\(([^\s)]+)\)/g), (m) => m[1]),
    ...Array.from(content.matchAll(/(?:src|href)="([^"]+)"/g), (m) => m[1]),
  ];
  for (const target of matches) {
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(target)) continue;
    const path = target.split("#")[0];
    if (!path) continue;
    const dest = resolve(root, dirname(file), path);
    const rel = relative(root, dest);
    checked++;
    if (rel === ".." || rel.startsWith("../") || rel.startsWith("..\\") || !existsSync(dest)) {
      failures.push(file + ": unresolved local link " + target);
    }
  }
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Checked " + docs.length + " Markdown files and " + checked + " local links; required files present.");
}
