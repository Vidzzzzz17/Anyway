import type { WorkspaceFile } from "./workspace-files";

export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 32;
const MAX_FILE_LENGTH = 1024 * 1024;
const encoder = new TextEncoder();

export function validateWorkspaceFileName(name: string) {
  // Flat workspace names only. Archives never create paths, links or hidden entries.
  return name.length <= 160 && /^[\p{L}\p{N}_-][\p{L}\p{N}_ .()+@-]*$/u.test(name) &&
    !/[. ]$/.test(name) && !/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name);
}

function validateFiles(value: unknown): WorkspaceFile[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_FILES) {
    throw new Error("A workspace contains 1 to 32 files.");
  }
  const names = new Set<string>();
  return value.map((file: unknown) => {
    if (typeof file !== "object" || !file) throw new Error("Invalid workspace file.");
    const { name, content, saved } = file as Partial<WorkspaceFile>;
    if (typeof name !== "string" || !validateWorkspaceFileName(name) ||
        names.has(name.normalize("NFC").toLowerCase())) {
      throw new Error("A file name is unsupported or appears more than once.");
    }
    names.add(name.normalize("NFC").toLowerCase());
    if (typeof content !== "string" || typeof saved !== "string" ||
        content.length > MAX_FILE_LENGTH || saved.length > MAX_FILE_LENGTH ||
        content.includes("\0") || saved.includes("\0")) {
      throw new Error("Each workspace file must be text and under 1 MB.");
    }
    return { name, content, saved };
  });
}

export function encodeWorkspaceBackup(files: WorkspaceFile[]): string {
  const text = JSON.stringify({ format: "anyway-workspace", version: 1, files: validateFiles(files) });
  if (encoder.encode(text).length > MAX_BACKUP_BYTES) throw new Error("A backup must be under 8 MB.");
  return text;
}

export function decodeWorkspaceBackup(text: string): WorkspaceFile[] {
  if (text.length > MAX_BACKUP_BYTES || encoder.encode(text).length > MAX_BACKUP_BYTES) {
    throw new Error("A backup must be under 8 MB.");
  }
  let data: { format?: unknown; version?: unknown; files?: unknown };
  try { data = JSON.parse(text); }
  catch { throw new Error("Choose a valid Anyway workspace backup."); }
  if (!data || data.format !== "anyway-workspace" || data.version !== 1) {
    throw new Error("This is not a supported Anyway workspace backup.");
  }
  return validateFiles(data.files);
}

function crc32(bytes: Uint8Array<ArrayBuffer>) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ -1) >>> 0;
}

// Uncompressed ZIP, UTF-8 file names, no filesystem or network access.
export function exportWorkspaceZip(files: WorkspaceFile[]): Uint8Array<ArrayBuffer> {
  let size = 0;
  const members = validateFiles(files).map(({ name, content }) => {
    const bytes = encoder.encode(content);
    size += bytes.length;
    if (size > MAX_BACKUP_BYTES) throw new Error("The source export must be under 8 MB.");
    return { name: encoder.encode(name), bytes, crc: crc32(bytes) };
  });
  const localSize = members.reduce((n, m) => n + 30 + m.name.length + m.bytes.length, 0);
  const centralSize = members.reduce((n, m) => n + 46 + m.name.length, 0);
  const archive = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(archive.buffer);
  const u16 = (at: number, value: number) => view.setUint16(at, value, true);
  const u32 = (at: number, value: number) => view.setUint32(at, value, true);
  let at = 0;
  let central = localSize;

  for (const m of members) {
    u32(at, 0x04034b50); u16(at + 4, 20); u16(at + 6, 0x800); u16(at + 12, 33);
    u32(at + 14, m.crc); u32(at + 18, m.bytes.length); u32(at + 22, m.bytes.length);
    u16(at + 26, m.name.length);
    archive.set(m.name, at + 30); archive.set(m.bytes, at + 30 + m.name.length);

    u32(central, 0x02014b50); u16(central + 4, 20); u16(central + 6, 20);
    u16(central + 8, 0x800); u16(central + 14, 33); u32(central + 16, m.crc);
    u32(central + 20, m.bytes.length); u32(central + 24, m.bytes.length);
    u16(central + 28, m.name.length); u32(central + 42, at);
    archive.set(m.name, central + 46);
    at += 30 + m.name.length + m.bytes.length;
    central += 46 + m.name.length;
  }

  u32(central, 0x06054b50); u16(central + 8, members.length); u16(central + 10, members.length);
  u32(central + 12, centralSize); u32(central + 16, localSize);
  return archive;
}
