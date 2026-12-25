import browser from "webextension-polyfill";
import type { BackgroundAction, BackgroundApi, BackgroundMessage } from "./types";
import { logger, openSettingsPage } from "./utils";
import { applyTabGroupRules, applyTabGroupRulesToAllTabs, groupTabsForRuleNow } from "./features/auto_tab_group/core";
import { handleFetchWeather } from "./features/new_tab/weather_api";
import { getBookmarks, openBookmark } from "./features/search_navigation/background/bookmarks";
import { executeCommand, getRecentCommands } from "./features/search_navigation/background/commands";
import { fetchFavicon } from "./features/search_navigation/background/favicon";
import { clearPopup, closeOverlaysOutsideWindow, toggleSearch } from "./features/search_navigation/background/overlay";
import { deleteSavedSession, listSavedSessions } from "./features/search_navigation/background/sessions";
import {
  focusAdjacentWindow,
  getActiveTab,
  getSearchableTabs,
  moveTab,
  restoreRecentlyClosed,
  selectAdjacentTab,
  switchToTab,
} from "./features/search_navigation/background/tabs";
import { checkAndPromptShortcuts } from "./features/shortcuts/core";

// Messages from the overlay, popup, settings and new tab pages

type Handlers = {
  [A in BackgroundAction]: (data: BackgroundApi[A]["data"]) => Promise<BackgroundApi[A]["response"]>;
};

const handlers: Handlers = {
  getSearchableTabs,
  getBookmarks,
  switchToTab: ({ tabId, windowId }) => switchToTab(tabId, windowId),
  restoreRecentlyClosed: ({ sessionId }) => restoreRecentlyClosed(sessionId),
  openBookmark: ({ url }) => openBookmark(url),
  fetchFavicon: ({ iconUrl }) => fetchFavicon(iconUrl),
  executeCommand: ({ commandKey, keyword }) => executeCommand(commandKey, keyword),
  getRecentCommands: ({ commandKey }) => getRecentCommands(commandKey),
  listSavedSessions,
  deleteSavedSession: ({ name }) => deleteSavedSession(name),
  groupTabsByRule: ({ ruleId }) => groupTabsForRuleNow(ruleId),
  fetchWeather: async ({ provider, city, unit }) => {
    try {
      return await handleFetchWeather(provider, city, unit);
    } catch (e) {
      logger("fetchWeather failed:", e);
      return { error: String(e) };
    }
  },
};

function isBackgroundMessage(message: unknown): message is BackgroundMessage {
  return (
    typeof message === "object" &&
    message !== null &&
    "action" in message &&
    typeof message.action === "string" &&
    Object.keys(handlers).includes(message.action)
  );
}

function handleMessage<A extends BackgroundAction>(message: { action: A; data?: BackgroundApi[A]["data"] }) {
  return handlers[message.action](message.data as BackgroundApi[A]["data"]);
}

browser.runtime.onMessage.addListener((message: unknown) =>
  isBackgroundMessage(message) ? handleMessage(message) : undefined
);

browser.runtime.onConnect.addListener((port) => {
  if (port.name === "popupSearchMode") {
    port.onDisconnect.addListener(clearPopup);
  }
});

// Extension lifecycle

browser.action.onClicked.addListener(openSettingsPage);

browser.runtime.onStartup.addListener(applyTabGroupRulesToAllTabs);

browser.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") await checkAndPromptShortcuts();
  // Caches written by versions up to 0.10.8.
  if (reason === "update") await browser.storage.local.remove(["bookmarks", "favicon_cache"]);
  await applyTabGroupRulesToAllTabs();
});

browser.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName === "local" && changes.tabGroupRules) await applyTabGroupRulesToAllTabs();
});

// Windows and tabs

browser.windows.onFocusChanged.addListener(closeOverlaysOutsideWindow);

browser.tabs.onCreated.addListener(async (tab) => {
  if (tab.url) await applyTabGroupRules(tab);
});

browser.tabs.onUpdated.addListener(async (_tabId, changeInfo, tab) => {
  if (changeInfo.url) await applyTabGroupRules(tab);
});

// Keyboard shortcuts

browser.commands.onCommand.addListener(async (command) => {
  try {
    const activeTab = await getActiveTab();
    if (activeTab?.id === undefined) return;

    switch (command) {
      case "open_and_close_search":
        return await toggleSearch(activeTab.id);
      case "kill_tab":
        return await browser.tabs.remove(activeTab.id);
      case "next_tab":
        return await selectAdjacentTab(1, activeTab);
      case "prev_tab":
        return await selectAdjacentTab(-1, activeTab);
      case "move_tab_left":
        return await moveTab(-1, activeTab);
      case "move_tab_right":
        return await moveTab(1, activeTab);
      case "next_win":
        return await focusAdjacentWindow(1, activeTab);
      case "prev_win":
        return await focusAdjacentWindow(-1, activeTab);
    }
  } catch (err) {
    logger("Error handling command:", err);
  }
});
