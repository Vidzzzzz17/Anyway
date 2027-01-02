import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const packaged = process.argv[2] ? path.resolve(process.argv[2]) : null;
const executable = packaged || (await import("electron")).default;
const artifacts = path.join(here, "..", "artifacts");
mkdirSync(artifacts, { recursive: true });
const run = mkdtempSync(path.join(artifacts, "smoke-"));
const userData = path.join(run, "profile");
mkdirSync(userData);
const app = spawn(String(executable), packaged ? [] : [path.resolve(here, "..")], {
  cwd: run,
  windowsHide: true,
  stdio: "inherit",
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: "",
    ANYWAY_SMOKE: "1",
    ANYWAY_USER_DATA: userData,
    ANYWAY_SMOKE_FOLDER: path.join(here, ".."),
  },
});
app.once("error", (error) => { console.error(error.message); process.exitCode = 1; });
app.once("close", (code) => {
  const screenshot = path.join(run, "artifacts", "smoke.png");
  if (code !== 0 || !existsSync(screenshot)) {
    console.error("Electron did not complete its window check. Exit code", code);
    process.exitCode = 1;
  } else {
    console.log("Verified renderer screenshot", screenshot);
  }
  rmSync(userData, { recursive: true, force: true, maxRetries: 4 });
});
