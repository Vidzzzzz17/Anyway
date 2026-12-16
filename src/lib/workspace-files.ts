export type WorkspaceFile = { name: string; content: string; saved: string };
export const sampleFiles: WorkspaceFile[] = Object.entries({
  '3d.js': '// Scene setup\nexport function start() {\n  console.log("Scene ready")\n}\n',
  'app.js': 'import { start } from "./3d.js"\n\nconst toggle = document.querySelector("#theme")\n\ntoggle.addEventListener("click", () => {\n  document.body.classList.toggle("alt")\n})\n\nstart()\n',
  'index.html': '<!doctype html>\n<html lang="en">\n<head>\n  <link rel="stylesheet" href="styles.css">\n</head>\n<body>\n  <button id="theme">Theme</button>\n  <script type="module" src="app.js"></script>\n</body>\n</html>\n',
  'README.md': '# anyway-demo\n\nA small project for trying Anyway.\n\n## Run\n\nServe this folder with any static web host, then open index.html.\n',
  'styles.css': ':root {\n  --bg: #ffffff;\n  --ink: #111111;\n}\n\nbody {\n  background: #fff;\n  color: var(--ink);\n  font-family: system-ui, sans-serif;\n}\n\n#theme {\n  padding: 8px 14px;\n}\n',
}).map(([name, content]) => ({ name, content, saved: content }));

export function themeProposal(content: string, system: boolean) {
  return content.replace('background: #fff;', 'background: var(--bg);') + (system
    ? '\n@media (prefers-color-scheme: dark) {\n  :root {\n    --bg: #14140f;\n    --ink: #f2f1ea;\n  }\n}\n'
    : '\nbody.alt {\n  --bg: #14140f;\n  --ink: #f2f1ea;\n}\n');
}