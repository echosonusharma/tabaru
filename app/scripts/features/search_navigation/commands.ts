export const COMMAND_PREFIX = "!";

/**
 * Search-overlay commands (`!key keyword`). To add one, describe it here and,
 * if it acts on the browser, register an executor in `background/commands.ts`.
 */
export interface CommandMeta {
  /** Trigger key (one or more chars), e.g. "s", "sv". */
  key: string;
  label: string;
  description: string;
  /** When false the command runs with no keyword, e.g. `!d`. */
  requiresKeyword: boolean;
  /** Picker lists saved sessions (deletable) instead of the command's own history. */
  savedSessionPicker?: boolean;
}

/** Order = order shown in the suggestion list. */
export const COMMANDS: readonly CommandMeta[] = [
  { key: "s", label: "Search", description: "Search the web or navigate to a domain", requiresKeyword: true },
  { key: "b", label: "Bookmarks", description: "Search through your bookmarks", requiresKeyword: true },
  { key: "d", label: "Close duplicates", description: "Close duplicate tabs across all windows", requiresKeyword: false },
  { key: "c", label: "Close matching", description: "Close every tab whose title or URL contains the keyword", requiresKeyword: true },
  { key: "sv", label: "Save session", description: "Snapshot the current window's tabs under a name", requiresKeyword: true },
  { key: "op", label: "Open session", description: "Restore a saved session by name in a new window", requiresKeyword: true, savedSessionPicker: true },
];

const COMMAND_MAP = new Map(COMMANDS.map((command) => [command.key, command]));

export interface ActiveCommand {
  command: CommandMeta;
  keyword: string;
}

export function isCommandKey(key: string): boolean {
  return COMMAND_MAP.has(key);
}

/** Commands taking a keyword activate on the space after the key, others on the key itself. */
export function parseActiveCommand(query: string): ActiveCommand | null {
  if (!query.startsWith(COMMAND_PREFIX)) return null;
  const rest = query.slice(COMMAND_PREFIX.length);
  const spaceIndex = rest.indexOf(" ");
  const command = COMMAND_MAP.get(spaceIndex < 0 ? rest : rest.slice(0, spaceIndex));
  if (!command) return null;

  if (!command.requiresKeyword) return { command, keyword: "" };
  return spaceIndex < 0 ? null : { command, keyword: rest.slice(spaceIndex + 1) };
}

/** Drops anything typed after a command that takes no keyword. */
export function clampQuery(query: string): string {
  const active = parseActiveCommand(query);
  return active && !active.command.requiresKeyword ? `${COMMAND_PREFIX}${active.command.key}` : query;
}
