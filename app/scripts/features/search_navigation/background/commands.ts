import browser from "webextension-polyfill";
import { StoreType } from "../../../types";
import { IS_FIREFOX, logger, Store } from "../../../utils";
import { toNavigationUrl } from "../navigation_url";
import { openSession, saveSession } from "./sessions";

const MAX_COMMAND_HISTORY = 5;

const commandHistoryStore = new Store<Record<string, string[]>>("commandHistory", StoreType.LOCAL);

async function searchWeb(keyword: string): Promise<boolean> {
  const url = toNavigationUrl(keyword);
  if (url) {
    await browser.tabs.create({ url });
  } else if (IS_FIREFOX) {
    const tab = await browser.tabs.create({});
    await browser.search.query({ text: keyword, tabId: tab.id });
  } else {
    await browser.search.query({ text: keyword, disposition: "NEW_TAB" });
  }
  return true;
}

async function closeTabs(tabs: browser.Tabs.Tab[]): Promise<boolean> {
  await browser.tabs.remove(tabs.flatMap(({ id }) => (id === undefined ? [] : [id])));
  return true;
}

async function closeMatchingTabs(keyword: string): Promise<boolean> {
  const needle = keyword.toLowerCase();
  const tabs = await browser.tabs.query({});
  return closeTabs(
    tabs.filter(({ url = "", title = "" }) => url.toLowerCase().includes(needle) || title.toLowerCase().includes(needle))
  );
}

/** Keeps one tab per URL: active > pinned > newest. */
async function closeDuplicateTabs(): Promise<boolean> {
  const tabs = await browser.tabs.query({});
  tabs.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || Number(b.pinned) - Number(a.pinned) || (b.id ?? 0) - (a.id ?? 0)
  );

  const seenUrls = new Set<string>();
  return closeTabs(
    tabs.filter(({ url }) => {
      if (!url) return false;
      if (seenUrls.has(url)) return true;
      seenUrls.add(url);
      return false;
    })
  );
}

/** `!b` is missing on purpose: the overlay handles it. */
const EXECUTORS = new Map<string, (keyword: string) => Promise<boolean>>([
  ["s", searchWeb],
  ["d", closeDuplicateTabs],
  ["c", closeMatchingTabs],
  ["sv", saveSession],
  ["op", openSession],
]);

export async function executeCommand(commandKey: string, rawKeyword: string): Promise<boolean> {
  const execute = EXECUTORS.get(commandKey);
  if (!execute) {
    logger(`Unknown command: ${commandKey}`);
    return false;
  }

  const keyword = rawKeyword.trim();
  // An empty keyword would match, and close, every tab.
  if (!keyword && commandKey !== "d") return false;
  if (keyword) await recordHistory(commandKey, keyword);
  return execute(keyword);
}

async function recordHistory(commandKey: string, keyword: string): Promise<void> {
  const history = (await commandHistoryStore.get()) ?? {};
  const previous = history[commandKey] ?? [];
  history[commandKey] = [keyword, ...previous.filter((k) => k !== keyword)].slice(0, MAX_COMMAND_HISTORY);
  await commandHistoryStore.set(history);
}

export async function getRecentCommands(commandKey: string): Promise<string[]> {
  return (await commandHistoryStore.get())?.[commandKey] ?? [];
}
