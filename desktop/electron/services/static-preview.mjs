import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

// Limit nested paths to web assets under real, non-hidden workspace directories.
const types = new Map(Object.entries({
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".mjs": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2",
}));

export async function startStaticPreview(root) {
  const entry = await fs.lstat(path.join(root, "index.html")).catch(() => null);
  if (!entry?.isFile() || entry.size > 8_000_000) throw new Error("Add index.html or a package.json with a dev script to start preview.");
  const prefix = "/" + randomUUID() + "/";
  const server = createServer(async (req, res) => {
    const miss = () => res.writeHead(404).end();
    const url = req.url.split("?")[0];
    if (req.method !== "GET" || req.headers.host !== "127.0.0.1:" + server.address()?.port ||
        !url.startsWith(prefix)) return miss();
    let name;
    try { name = decodeURIComponent(url.slice(prefix.length)) || "index.html"; }
    catch { return miss(); }
    if (/%2f|%5c/i.test(url)) return miss();
    const parts = name.split("/");
    if (parts.length > 12 || parts.some((part) =>
      !/^[a-z0-9_-][a-z0-9_. -]*$/i.test(part) || /[. ]$/.test(part) || /^node_modules$/i.test(part))) return miss();
    const type = types.get(path.extname(name).toLowerCase());
    if (!type) return miss();
    try {
      let file = root;
      for (const segment of parts.slice(0, -1)) {
        file = path.join(file, segment);
        if (!(await fs.lstat(file)).isDirectory()) return miss();
      }
      file = path.join(file, parts.at(-1));
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.size > 8_000_000 || path.relative(file, await fs.realpath(file)) !== "") return miss();
      const data = await fs.readFile(file);
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; object-src 'none'; form-action 'none'" });
      res.end(data);
    } catch { miss(); }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address();
  return { port, url: "http://127.0.0.1:" + port + prefix, close() { server.close(); server.closeAllConnections(); } };
}
