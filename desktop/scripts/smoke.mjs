import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const userData = path.join(here, "..", "artifacts", ".smoke-user-data");
mkdirSync(path.join(here, "..", "artifacts"), { recursive: true });
mkdirSync(userData, { recursive: true });

const { default: electronPath } = await import("electron");
const app = spawn(String(electronPath), ["."], {
  stdio: "inherit",
  env: {
    ...process.env,
    ANYWAY_SMOKE: "1",
    ANYWAY_USER_DATA: userData,
    ANYWAY_SMOKE_FOLDER: path.join(here, ".."),
  },
});
app.on("exit", (code) => process.exit(code ?? 0));
