import { describe, expect, it } from "vitest";
import { sampleFiles } from "@/lib/workspace-files";
import { encodeWorkspaceBackup, decodeWorkspaceBackup, exportWorkspaceZip } from "@/lib/workspace-transfer";

describe("browser workspace transfers", () => {
  it("restores edited files and the original content without persisting anything", () => {
    const files = [{ name: "Résumé.txt", content: "edited 🧪", saved: "original" }];
    expect(decodeWorkspaceBackup(encodeWorkspaceBackup(files))).toEqual(files);
  });

  it("rejects unsupported backups, paths, duplicates and binary data", () => {
    for (const name of ["../index.html", "site/index.html", "ZZ\\run.cmd", ".env", "CON.txt"]) {
      expect(() => encodeWorkspaceBackup([{ name, content: "", saved: "" }])).toThrow();
    }
    expect(() => encodeWorkspaceBackup([
      { name: "Résumé.txt", content: "", saved: "" },
      { name: "Résumé.TXT", content: "", saved: "" },
    ])).toThrow();
    expect(() => decodeWorkspaceBackup('{"format":"anyway-workspace","version":999,"files":[]}')).toThrow();
    expect(() => decodeWorkspaceBackup("x".repeat(8 * 1024 * 1024 + 1))).toThrow();
    expect(() => exportWorkspaceZip([{ name: "file.txt", content: "\0", saved: "" }])).toThrow();
  });

  it("stores UTF-8 source, CRCs, and central-directory offsets without the backup baseline", () => {
    const archive = exportWorkspaceZip([{ name: "Résumé.txt", content: "123456789", saved: "private baseline" }]);
    const view = new DataView(archive.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint16(6, true)).toBe(0x0800);
    expect(view.getUint32(14, true)).toBe(0xcbf43926);
    const nameLength = view.getUint16(26, true);
    const decoder = new TextDecoder();
    expect(decoder.decode(archive.slice(30, 30 + nameLength))).toBe("Résumé.txt");
    expect(decoder.decode(archive.slice(30 + nameLength, 39 + nameLength))).toBe("123456789");
    const end = archive.length - 22;
    const central = view.getUint32(end + 16, true);
    expect(view.getUint32(central, true)).toBe(0x02014b50);
    expect(view.getUint32(central + 42, true)).toBe(0);
    expect(decoder.decode(archive)).not.toContain("private baseline");
  });

  it("includes the sample's complete static site and module entry", () => {
    const archive = exportWorkspaceZip(sampleFiles);
    const text = new TextDecoder().decode(archive);
    expect(text).toContain('<script type="module" src="app.js">');
    expect(text).toContain('from "./3d.js"');
    expect(text).toContain('href="styles.css"');
  });
});
