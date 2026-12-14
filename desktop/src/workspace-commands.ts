export function outlineExtension(path: string): string | undefined {
  return path.match(/\.([cm]?[jt]s|[jt]sx|md|markdown)$/i)?.[1].toLowerCase();
}

export type WorkspaceCommand = {
  id: string;
  name: string;
  group: string;
  shortcut?: string;
  aliases?: string;
  disabled?: boolean;
  run: () => void;
};

function normalize(text: string): string {
  return text.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function rankCommands(commands: readonly WorkspaceCommand[], query: string): WorkspaceCommand[] {
  const wanted = normalize(query);
  const tokens = wanted.split(" ").filter(Boolean);
  const matches: { command: WorkspaceCommand; score: number; order: number }[] = [];
  commands.forEach((command, order) => {
    if (command.disabled) return;
    const name = normalize(command.name);
    const aliases = normalize(`${command.group} ${command.aliases ?? ""} ${command.shortcut ?? ""}`);
    if (!tokens.every((token) => name.includes(token) || aliases.includes(token))) return;
    const score = !wanted ? 0 : name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(wanted) ? 2 : 3;
    matches.push({ command, score, order });
  });
  return matches.sort((a, b) => a.score - b.score || a.order - b.order).map(({ command }) => command);
}

export function lineTarget(text: string, raw: string): { line: number; column: number } | null {
  const match = raw.trim().match(/^([1-9]\d{0,7})(?::([1-9]\d{0,7}))?$/);
  if (!match) return null;
  const line = Number(match[1]), column = Number(match[2] ?? 1);
  const value = text.split(/\r\n|[\r\n]/)[line - 1];
  return value !== undefined && column <= value.length + 1 ? { line, column } : null;
}
