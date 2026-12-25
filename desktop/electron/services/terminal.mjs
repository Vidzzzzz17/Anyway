import { spawn } from "node:child_process";
import { getRoot } from "./files.mjs";

let child = null;
let sender = null;

export function setTerminalSender(webContents) {
  sender = webContents;
}

function emit(channel, payload) {
  if (sender && !sender.isDestroyed()) sender.send(channel, payload);
}

export function isRunning() {
  return Boolean(child);
}

export function run(command, cwd) {
  const text = String(command ?? "").trim();
  if (!text) throw new Error("Enter a command.");
  if (child) throw new Error("A command is already running. Stop it first.");
  const workingDir = cwd || getRoot();
  if (!workingDir) throw new Error("Open a folder first.");

  const isWin = process.platform === "win32";
  const shell = isWin ? "powershell.exe" : "/bin/bash";
  const args = isWin
    ? ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", text]
    : ["-lc", text];

  emit("term:data", { stream: "system", text: `$ ${text}\n` });
  child = spawn(shell, args, {
    cwd: workingDir,
    windowsHide: true,
    env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1", TERM: "xterm-256color" },
  });

  child.stdout.on("data", (chunk) => emit("term:data", { stream: "out", text: chunk.toString() }));
  child.stderr.on("data", (chunk) => emit("term:data", { stream: "err", text: chunk.toString() }));
  child.on("error", (error) => {
    emit("term:data", { stream: "err", text: `${error.message}\n` });
    if (child) {
      child = null;
      emit("term:exit", { code: null, signal: "spawn-error" });
    }
  });
  child.on("exit", (code, signal) => {
    child = null;
    emit("term:exit", { code, signal });
    emit("term:data", {
      stream: "system",
      text: `\n[process exited${code !== null ? ` with code ${code}` : ""}${signal ? ` (${signal})` : ""}]\n`,
    });
  });
  return { pid: child.pid };
}

export function stop() {
  if (!child) return { stopped: false };
  const pid = child.pid;
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
  } else {
    child.kill("SIGTERM");
  }
  return { stopped: true };
}

export function dispose() {
  try {
    stop();
  } catch {
    /* ignore */
  }
}
