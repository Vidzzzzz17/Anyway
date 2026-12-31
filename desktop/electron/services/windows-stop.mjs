import path from "node:path";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";

// Keep the parent alive until its descendants have been stopped. Some Windows
// environments deny taskkill even for processes launched by this window.
export function stopWindowsTree(child) {
  const pid = child.pid;
  if (!Number.isSafeInteger(pid) || pid <= 0) return;
  const exe = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
  const options = { windowsHide: true, timeout: 4200 };
  execFile(exe, ["/PID", String(pid), "/T", "/F"], options, (error) => {
    if (!error || child.exitCode !== null || child.signalCode !== null) return;
    const pwsh = (process.env.PATH ?? "").split(path.delimiter)
      .filter((dir) => path.isAbsolute(dir))
      .map((dir) => path.join(dir, "pwsh.exe")).find((file) => existsSync(file));
    if (!pwsh) return child.kill();
    const script = [
      "$ErrorActionPreference = 'Stop'",
      "$root = Get-Process -Id " + pid,
      "if ($root.Parent.Id -ne " + process.pid + ") { exit 1 }",
      "$tree = @{}",
      "foreach ($item in Get-Process) { if ($item.StartTime -ge $root.StartTime) { $parent = $item.Parent; if ($parent) { $tree[$parent.Id] += @($item) } } }",
      "function Stop-ChildTree($item) { foreach ($entry in $tree[$item.Id]) { Stop-ChildTree $entry }; if (!$item.HasExited) { $item.Kill() } }",
      "Stop-ChildTree $root",
    ].join("; ");
    execFile(pwsh, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], options,
      (failure) => { if (failure && child.exitCode === null) child.kill(); });
  });
}
