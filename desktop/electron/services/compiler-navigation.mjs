import path from "node:path";
import ts from "typescript";

const projectRoot = "/project";
const compilerOptions = Object.freeze({
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowJs: true,
  allowImportingTsExtensions: true,
  noEmit: true,
  noLib: true,
  types: [],
  jsx: ts.JsxEmit.Preserve,
});

// The host ONLY sees validated source text. It never calls ts.sys,
// reads tsconfig/package.json, loads a plugin, emits or evaluates code.
export function analyzeCompilerSymbols({ files, active, symbol, line, column, rename, cap }) {
  const absolute = (relative) => path.posix.join(projectRoot, relative);
  const paths = new Map(files
    .map(({ relative, content }) => [absolute(relative), content])
    .filter(([name]) => name.startsWith(projectRoot + "/")));
  const fileName = absolute(active);
  const activeText = paths.get(fileName);
  if (typeof activeText !== "string") return null;
  const activeFile = ts.createSourceFile(fileName, activeText, ts.ScriptTarget.ESNext, false);
  const starts = activeFile.getLineStarts();
  if (line < 1 || line > starts.length || column < 1) return null;
  const position = starts[line - 1] + column - 1;
  if (position + symbol.length > (starts[line] ?? activeText.length) ||
      activeText.slice(position, position + symbol.length) !== symbol) return null;

  const dirs = new Set([projectRoot]);
  for (const name of paths.keys()) {
    for (let dir = path.posix.dirname(name); dir !== "/" && !dirs.has(dir); dir = path.posix.dirname(dir))
      dirs.add(dir);
  }
  const memory = {
    fileExists: (name) => paths.has(name),
    readFile: (name) => paths.get(name),
    directoryExists: (name) => dirs.has(name),
    getCurrentDirectory: () => projectRoot,
    useCaseSensitiveFileNames: () => true,
  };
  const host = {
    ...memory,
    getScriptFileNames: () => [...paths.keys()],
    getCompilationSettings: () => compilerOptions,
    getScriptVersion: () => "0",
    getScriptSnapshot: (name) => {
      const source = paths.get(name);
      return source === undefined ? undefined : ts.ScriptSnapshot.fromString(source);
    },
    getDefaultLibFileName: () => "/unused.d.ts",
    resolveModuleNames: (names, containingFile) => names.map((moduleName) =>
      /^\.{1,2}\//.test(moduleName)
        ? ts.resolveModuleName(moduleName, containingFile, compilerOptions, memory).resolvedModule
        : undefined),
  };
  const service = ts.createLanguageService(host);
  try {
    const lookup = service.getDefinitionAndBoundSpan(fileName, position);
    const program = service.getProgram();
    const bound = lookup?.textSpan;
    if (!bound || position < bound.start || position >= bound.start + bound.length ||
        !lookup.definitions?.some((definition) => paths.has(definition.fileName))) return null;

    const localDefinitions = lookup.definitions.filter((entry) => {
      if (!paths.has(entry.fileName)) return false;
      const source = program?.getSourceFile(entry.fileName);
      if (!source) return false;
      for (let node = ts.getTokenAtPosition(source, entry.textSpan.start); node; node = node.parent) {
        if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
          const moduleSpecifier = node.moduleSpecifier;
          if (moduleSpecifier && ts.isStringLiteral(moduleSpecifier)) {
            return /^\.{1,2}\//.test(moduleSpecifier.text) &&
              !!ts.resolveModuleName(moduleSpecifier.text, entry.fileName, compilerOptions, memory).resolvedModule;
          }
          break;
        }
      }
      return true;
    });
    if (!localDefinitions.length) return null;

    const result = { definitions: [], references: [], renameLocations: [], renameReason: "", limited: false };
    function add(bucket, kind, entry, seen) {
      const text = paths.get(entry.fileName);
      const source = program?.getSourceFile(entry.fileName);
      if (text === undefined || !source || !entry.textSpan?.length) return;
      const { start, length } = entry.textSpan;
      if (start < 0 || start + length > text.length) return;
      const key = entry.fileName + ":" + start + ":" + length;
      if (seen.has(key)) return;
      seen.add(key);
      if (bucket.length >= cap) {
        result.limited = true;
        return;
      }
      const location = source.getLineAndCharacterOfPosition(start);
      const lines = source.getLineStarts();
      const spelling = text.slice(start, start + length);
      if (kind === "rename" && (spelling.length > 100 || /[\n\r]/.test(spelling))) {
        result.limited = true;
        return;
      }
      bucket.push({
        kind, relative: entry.fileName.slice(projectRoot.length + 1),
        line: location.line + 1, column: location.character + 1, spelling,
        text: text.slice(Math.max(lines[location.line], start - 56),
          Math.min(lines[location.line + 1] ?? text.length, start + length + 94)).trim(),
        ...(kind === "rename" ? { prefix: entry.prefixText ?? "", suffix: entry.suffixText ?? "" } : {}),
      });
    }

    if (rename) {
      const info = service.getRenameInfo(fileName, position, { allowRenameOfImportPath: false });
      if (!info.canRename || info.fileToRename) {
        result.renameReason = "TypeScript could not rename this identifier in the project.";
      } else {
        const seen = new Set();
        const sites = service.findRenameLocations(fileName, position, false, false, true) ?? [];
        for (const entry of sites) add(result.renameLocations, "rename", entry, seen);
        if (!result.renameLocations.length) result.renameReason = "No supported rename locations were found.";
      }
      return result;
    }

    const seen = new Set();
    for (const definition of localDefinitions) add(result.definitions, "definition", definition, seen);
    function addReferences(name, offset) {
      for (const group of service.findReferences(name, offset) ?? []) {
        for (const ref of group.references) {
          if (!ref.isDefinition) add(result.references, "reference", ref, seen);
        }
      }
    }
    addReferences(fileName, position);
    // Starting from the resolved declaration includes other local import aliases
    // without conflating distinct, same-named declarations.
    for (const definition of localDefinitions.slice(0, 5)) {
      if (!result.limited) addReferences(definition.fileName, definition.textSpan.start);
    }
    if (localDefinitions.length > 5) result.limited = true;
    return result.definitions.length ? result : null;
  } finally {
    service.dispose();
  }
}
