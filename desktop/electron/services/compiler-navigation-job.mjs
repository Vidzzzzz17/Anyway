import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";

const workerPath = fileURLToPath(new URL("./compiler-navigation-worker.mjs", import.meta.url))
  .replace(/([/\\])app\.asar([/\\])/, "$1app.asar.unpacked$2");

export function runCompilerNavigation(request, isCurrent = () => true, timeout = 3_500) {
  return new Promise((resolve) => {
    let worker;
    try {
      worker = new Worker(workerPath, {
        workerData: request,
        resourceLimits: { maxOldGenerationSizeMb: 160, stackSizeMb: 4 },
        execArgv: [],
      });
    } catch {
      resolve(null);
      return;
    }
    let done = false;
    const timer = setTimeout(() => finish(null), timeout);
    const checking = setInterval(() => { if (!isCurrent()) finish(null); }, 100);
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearInterval(checking);
      void worker.terminate().catch(() => {});
      resolve(value);
    }
    worker.once("message", finish);
    worker.once("error", () => finish(null));
    worker.once("exit", () => finish(null));
  });
}
