import { parentPort, workerData } from "node:worker_threads";
import { analyzeSyntax } from "./compiler-navigation-syntax.mjs";
import { analyzeCompilerSymbols } from "./compiler-navigation.mjs";

try {
  parentPort?.postMessage(workerData?.mode === "syntax"
    ? analyzeSyntax(workerData.extension, workerData.buffer)
    : analyzeCompilerSymbols(workerData));
} catch {
  parentPort?.postMessage(null);
}
