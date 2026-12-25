import type { WeatherData } from "./features/new_tab/weather_api";

export type TabGroupColor = 'grey' | 'blue' | 'red' | 'yellow' | 'green' | 'pink' | 'purple' | 'cyan' | 'orange';

export interface TabGroupRule {
  id: string;
  pattern: string;
  title?: string;
  color?: TabGroupColor;
  collapsed?: boolean;
  enabled?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export type ManagedTabGroupMap = Record<string, Record<string, number>>;

export type WeatherProvider = 'open-meteo' | 'wttr';
export type TemperatureUnit = 'C' | 'F';

/** Messages handled by the service worker: action → payload and response. */
export interface BackgroundApi {
  getSearchableTabs: { data?: undefined; response: SearchableTab[] };
  getBookmarks: { data?: undefined; response: BookmarkItem[] };
  switchToTab: { data: { tabId: number; windowId?: number }; response: boolean };
  restoreRecentlyClosed: { data: { sessionId: string }; response: boolean };
  openBookmark: { data: { url: string }; response: boolean };
  fetchFavicon: { data: { iconUrl: string }; response: string };
  executeCommand: { data: { commandKey: string; keyword: string }; response: boolean };
  getRecentCommands: { data: { commandKey: string }; response: string[] };
  listSavedSessions: { data?: undefined; response: string[] };
  deleteSavedSession: { data: { name: string }; response: boolean };
  groupTabsByRule: { data: { ruleId: string }; response: boolean };
  fetchWeather: {
    data: { provider: WeatherProvider; city: string; unit: TemperatureUnit };
    response: WeatherData | { error: string };
  };
}

export type BackgroundAction = keyof BackgroundApi;
export type BackgroundResponse<A extends BackgroundAction> = BackgroundApi[A]["response"];
export type BackgroundMessage<A extends BackgroundAction = BackgroundAction> = {
  [K in A]: { action: K } & Pick<BackgroundApi[K], "data">;
}[A];

/** Messages the service worker sends to a content script or the popup. */
export type OverlayMessage = { action: "openSearch" | "closeSearchTab" | "closePopup" };

export enum StoreType {
  LOCAL = "local",
  SESSION = "session",
}

interface SearchableTabBase {
  resultId: string;
  title: string;
  url: string;
  favIconUrl?: string;
}

export interface OpenTabInfo extends SearchableTabBase {
  source: "open";
  tabId: number;
  windowId?: number;
  active: boolean;
  inCurrentWindow: boolean;
}

export interface RecentlyClosedTabInfo extends SearchableTabBase {
  source: "recent";
  sessionId: string;
}

export type SearchableTab = OpenTabInfo | RecentlyClosedTabInfo;

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  favIconUrl?: string;
  parentId?: string;
  parentTitle?: string;
}
