import browser from "webextension-polyfill";
import type { OpenTabInfo, RecentlyClosedTabInfo, SearchableTab } from "../../../types";
import { browserFaviconUrl, getNewTabUrls, logger } from "../../../utils";

const MAX_RECENT_TABS = 6;

/** Asks the browser each time: a stored copy goes stale whenever the worker misses an event. */
export async function getActiveTab(): Promise<browser.Tabs.Tab | undefined> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab) return tab;

  // The last focused window can be one without tabs, e.g. detached devtools.
  const windows = await browser.windows.getAll({ populate: true, windowTypes: ["normal"] });
  const window = windows.find((w) => w.focused) ?? windows[0];
  return window?.tabs?.find((t) => t.active);
}

export async function getSearchableTabs(): Promise<SearchableTab[]> {
  const newTabUrls = getNewTabUrls();
  const [tabs, activeTab, recentTabs] = await Promise.all([
    browser.tabs.query({}),
    getActiveTab(),
    getRecentlyClosedTabs(newTabUrls),
  ]);

  const openTabs: OpenTabInfo[] = [];
  for (const tab of tabs) {
    const url = tab.url || tab.pendingUrl || "";
    if (tab.id === undefined || newTabUrls.has(url)) continue;
    openTabs.push({
      source: "open",
      resultId: `open:${tab.id}`,
      tabId: tab.id,
      windowId: tab.windowId,
      title: tab.title || url,
      url,
      favIconUrl: browserFaviconUrl(url) ?? tab.favIconUrl,
      active: tab.active,
      inCurrentWindow: tab.windowId === activeTab?.windowId,
    });
  }

  return [...openTabs, ...recentTabs];
}

/** Optional extra: failing here must not hide the open tabs. */
async function getRecentlyClosedTabs(newTabUrls: Set<string>): Promise<RecentlyClosedTabInfo[]> {
  try {
    const sessions = await browser.sessions.getRecentlyClosed({ maxResults: MAX_RECENT_TABS });
    const seenUrls = new Set(newTabUrls);
    const recentTabs: RecentlyClosedTabInfo[] = [];

    for (const { tab } of sessions) {
      const url = tab?.url ?? "";
      if (!tab?.sessionId || seenUrls.has(url)) continue;
      seenUrls.add(url);
      recentTabs.push({
        source: "recent",
        resultId: `recent:${tab.sessionId}`,
        sessionId: tab.sessionId,
        title: tab.title || url,
        url,
        favIconUrl: browserFaviconUrl(url) ?? tab.favIconUrl,
      });
    }
    return recentTabs;
  } catch (error) {
    logger("Failed to get recently closed tabs:", error);
    return [];
  }
}

export async function switchToTab(tabId: number, windowId?: number): Promise<boolean> {
  if (windowId !== undefined) {
    await browser.windows.update(windowId, { focused: true });
  }
  await browser.tabs.update(tabId, { active: true });
  return true;
}

export async function restoreRecentlyClosed(sessionId: string): Promise<boolean> {
  await browser.sessions.restore(sessionId);
  return true;
}

export async function selectAdjacentTab(direction: 1 | -1, activeTab: browser.Tabs.Tab): Promise<void> {
  const tabs = await browser.tabs.query({ windowId: activeTab.windowId });
  tabs.sort((a, b) => a.index - b.index);
  const currentIndex = tabs.findIndex((tab) => tab.id === activeTab.id);
  if (currentIndex === -1 || tabs.length <= 1) return;

  const next = tabs[(currentIndex + direction + tabs.length) % tabs.length];
  await browser.tabs.update(next.id, { active: true });
}

export async function focusAdjacentWindow(direction: 1 | -1, activeTab: browser.Tabs.Tab): Promise<void> {
  const windows = await browser.windows.getAll({ windowTypes: ["normal"] });
  const ids = windows.flatMap(({ id }) => (id === undefined ? [] : [id])).sort((a, b) => a - b);
  const currentIndex = ids.findIndex((id) => id === activeTab.windowId);
  if (currentIndex === -1 || ids.length <= 1) return;

  await browser.windows.update(ids[(currentIndex + direction + ids.length) % ids.length], { focused: true });
}

export async function moveTab(direction: 1 | -1, activeTab: browser.Tabs.Tab): Promise<void> {
  if (activeTab.id === undefined || activeTab.pinned) return;

  const tabs = await browser.tabs.query({ windowId: activeTab.windowId });
  const pinnedCount = tabs.filter((tab) => tab.pinned).length;
  const rangeSize = tabs.length - pinnedCount;
  if (rangeSize <= 1) return;

  const position = activeTab.index - pinnedCount;
  const newPosition = (position + direction + rangeSize) % rangeSize;
  await browser.tabs.move(activeTab.id, { index: pinnedCount + newPosition });
}
