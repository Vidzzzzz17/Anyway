import { parentPort, workerData } from "node:worker_threads";
import { analyzeOutline } from "./compiler-navigation-outline.mjs";
import { analyzeSyntax } from "./compiler-navigation-syntax.mjs";
import { analyzeCompilerSymbols } from "./compiler-navigation.mjs";

try {
  parentPort?.postMessage(workerData?.mode === "syntax"
    ? analyzeSyntax(workerData.extension, workerData.buffer)
    : workerData?.mode === "outline"
      ? analyzeOutline(workerData.extension, workerData.buffer)
      : analyzeCompilerSymbols(workerData));
} catch {
  parentPort?.postMessage(null);
}
