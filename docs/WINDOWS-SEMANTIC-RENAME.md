# Review a semantic rename in Anyway for Windows

1. Save the open files and put the caret on the JavaScript or TypeScript identifier.
2. Press **F2**, enter a new name, and choose **Review rename**.
3. Inspect the affected file diffs, then choose **Accept** (or **Accept all**).
4. The editor's Undo button can restore the reviewed changes if the affected files are still unchanged.

The TypeScript language service finds bindings, so independent declarations with the same name are not text-replaced. The preview does not write files or call a model. Accept reruns the analysis over saved files and refuses stale results. This initial implementation is deliberately limited to plain, bounded JS/TS workspaces with relative imports that resolve within the folder. Projects with TS/JS configs, unresolved or external modules, dynamic references, linked or unsupported sources, incomplete scans, or more than six affected files cannot be applied. Collision detection conservatively refuses an identifier already used elsewhere in the scanned workspace. Callers outside the open folder are not checked; this is not a package-wide API migration facility.
