import { useEffect, useMemo, useState } from "preact/hooks";
import type { BookmarkItem, SearchableTab } from "../../types";
import { broadcastMsgToServiceWorker } from "../../utils";
import { ActiveCommand, clampQuery, COMMAND_PREFIX, CommandMeta, COMMANDS, parseActiveCommand } from "./commands";
import { getMathResult } from "./math";
import { rankByKeyword } from "./ranking";

const BOOKMARK_RESULT_LIMIT = 50;

type MathResult = NonNullable<ReturnType<typeof getMathResult>>;

/** "failed" is kept apart from an empty list, so an error never reads as "no tabs". */
export type Loadable<T> = T | "loading" | "failed";

/** What the overlay shows for the current query. */
export type SearchView =
  | { mode: "tabs"; tabs: Loadable<SearchableTab[]>; math: MathResult | null }
  | { mode: "suggest"; commands: readonly CommandMeta[] }
  | { mode: "bookmarks"; bookmarks: Loadable<BookmarkItem[]> }
  | { mode: "command"; active: ActiveCommand; picks: string[] };

function mapLoaded<T>(value: Loadable<T[]>, fn: (items: T[]) => T[]): Loadable<T[]> {
  return typeof value === "string" ? value : fn(value);
}

/** Keeps folders together, ordered by their best-ranked bookmark. */
function groupByFolder(bookmarks: BookmarkItem[]): BookmarkItem[] {
  const folders = new Map<string | undefined, BookmarkItem[]>();
  for (const bookmark of bookmarks) {
    const folder = folders.get(bookmark.parentId);
    if (folder) folder.push(bookmark);
    else folders.set(bookmark.parentId, [bookmark]);
  }
  return [...folders.values()].flat();
}

function matchCommands(filter: string): readonly CommandMeta[] {
  return COMMANDS.filter(({ key, label }) => key.startsWith(filter) || label.toLowerCase().includes(filter));
}

function countItems(view: SearchView): number {
  switch (view.mode) {
    case "tabs":
      return (typeof view.tabs === "string" ? 0 : view.tabs.length) + (view.math ? 1 : 0);
    case "suggest":
      return view.commands.length;
    case "bookmarks":
      return typeof view.bookmarks === "string" ? 0 : view.bookmarks.length;
    case "command":
      return view.picks.length;
  }
}

function fetchPicks(command: CommandMeta): Promise<string[] | null> {
  return command.savedSessionPicker
    ? broadcastMsgToServiceWorker({ action: "listSavedSessions" })
    : broadcastMsgToServiceWorker({ action: "getRecentCommands", data: { commandKey: command.key } });
}

export function useSearch() {
  const [query, setRawQuery] = useState("");
  const [allTabs, setAllTabs] = useState<Loadable<SearchableTab[]>>("loading");
  const [allBookmarks, setAllBookmarks] = useState<Loadable<BookmarkItem[]>>("loading");
  const [picks, setPicks] = useState<string[]>([]);
  // -1: the typed keyword is selected rather than a row of the picker.
  const [rawIndex, setSelectedIndex] = useState(0);

  const active = useMemo(() => parseActiveCommand(query), [query]);
  const isBookmarkMode = active?.command.key === "b";
  const pickCommand = active?.command.requiresKeyword && !isBookmarkMode ? active.command : null;

  useEffect(() => {
    broadcastMsgToServiceWorker({ action: "getSearchableTabs" }).then((tabs) => setAllTabs(tabs ?? "failed"));
  }, []);

  useEffect(() => {
    if (!isBookmarkMode) return;
    broadcastMsgToServiceWorker({ action: "getBookmarks" }).then((items) => setAllBookmarks(items ?? "failed"));
  }, [isBookmarkMode]);

  useEffect(() => {
    setPicks([]);
    if (!pickCommand) return;
    let cancelled = false;
    fetchPicks(pickCommand).then((items) => {
      if (!cancelled) setPicks(items ?? []);
    });
    return () => { cancelled = true; };
  }, [pickCommand]);

  const view = useMemo((): SearchView => {
    if (active && isBookmarkMode) {
      return {
        mode: "bookmarks",
        bookmarks: mapLoaded(allBookmarks, (items) =>
          groupByFolder(rankByKeyword(active.keyword, items).slice(0, BOOKMARK_RESULT_LIMIT))
        ),
      };
    }
    if (active) return { mode: "command", active, picks };
    if (query.startsWith(COMMAND_PREFIX)) {
      return { mode: "suggest", commands: matchCommands(query.slice(COMMAND_PREFIX.length).toLowerCase()) };
    }
    return {
      mode: "tabs",
      tabs: mapLoaded(allTabs, (items) => rankByKeyword(query, items)),
      math: getMathResult(query),
    };
  }, [query, active, isBookmarkMode, allTabs, allBookmarks, picks]);

  const minIndex = view.mode === "command" ? -1 : 0;
  const maxIndex = Math.max(minIndex, countItems(view) - 1);

  return {
    query,
    view,
    selectedIndex: Math.min(rawIndex, maxIndex),
    setQuery: (next: string) => {
      const clamped = clampQuery(next);
      const command = parseActiveCommand(clamped)?.command;
      setRawQuery(clamped);
      setSelectedIndex(command && command.key !== "b" ? -1 : 0);
    },
    moveSelection: (direction: 1 | -1) =>
      setSelectedIndex((index) => Math.max(minIndex, Math.min(maxIndex, Math.min(index, maxIndex) + direction))),
    deleteSavedSession: async (name: string) => {
      const deleted = await broadcastMsgToServiceWorker({ action: "deleteSavedSession", data: { name } });
      if (deleted) setPicks((current) => current.filter((pick) => pick !== name));
    },
  };
}
