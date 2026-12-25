import { spawn } from "node:child_process";
import net from "node:net";

const PORT = 5199;

function waitForPort(port, timeoutMs = 60_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = net.connect({ port, host: "127.0.0.1" });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error("Vite did not start"));
        else setTimeout(attempt, 250);
      });
    };
    attempt();
  });
}

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const vite = spawn(npx, ["vite", "--port", String(PORT), "--strictPort"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

await waitForPort(PORT);
const { default: electronPath } = await import("electron");
const app = spawn(String(electronPath), ["."], {
  stdio: "inherit",
  env: { ...process.env, VITE_DEV_SERVER_URL: `http://localhost:${PORT}` },
});

app.on("exit", (code) => {
  vite.kill();
  process.exit(code ?? 0);
});
process.on("SIGINT", () => {
  app.kill();
  vite.kill();
  process.exit(0);
});
