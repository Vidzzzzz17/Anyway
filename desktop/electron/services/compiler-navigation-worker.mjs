import { parentPort, workerData } from "node:worker_threads";
import { analyzeCompilerSymbols } from "./compiler-navigation.mjs";

try {
  parentPort?.postMessage(analyzeCompilerSymbols(workerData));
} catch {
  parentPort?.postMessage(null);
}
