import browser from "webextension-polyfill";
import { BackgroundAction, BackgroundMessage, BackgroundResponse, StoreType } from "./types";

export const IS_FIREFOX = typeof navigator !== "undefined" && navigator.userAgent.toLowerCase().includes("firefox");

// Chromium-only `_favicon` endpoint; undefined on Firefox.
export function browserFaviconUrl(pageUrl: string, size = 32): string | undefined {
  if (IS_FIREFOX) return undefined;
  try {
    if (!new URL(pageUrl).hostname) return undefined;
    return `${browser.runtime.getURL("/_favicon/")}?pageUrl=${encodeURIComponent(pageUrl)}&size=${size}`;
  } catch {
    return undefined;
  }
}

type BrowserKey = "chromium" | "edge" | "firefox" | "opera" | "vivaldi";

type BrowserConfig = {
  newTabUrls: string[];
  shortcutsPageUrl: string;
};

const BROWSER_CONFIG_MAP: Record<BrowserKey, BrowserConfig> = {
  chromium: {
    newTabUrls: ["chrome://newtab/"],
    shortcutsPageUrl: "chrome://extensions/shortcuts",
  },
  edge: {
    newTabUrls: ["edge://newtab/"],
    shortcutsPageUrl: "edge://extensions/shortcuts",
  },
  firefox: {
    newTabUrls: ["about:newtab"],
    shortcutsPageUrl: "about:addons",
  },
  opera: {
    newTabUrls: ["opera://startpage/"],
    shortcutsPageUrl: "opera://extensions/shortcuts",
  },
  vivaldi: {
    newTabUrls: ["vivaldi://newtab/"],
    shortcutsPageUrl: "vivaldi://extensions",
  },
};

function getBrowserKey(): BrowserKey {
  const userAgent = navigator.userAgent.toLowerCase();

  if (userAgent.includes("edg/")) {
    return "edge";
  }
  if (userAgent.includes("opr/") || userAgent.includes("opera")) {
    return "opera";
  }
  if (userAgent.includes("vivaldi")) {
    return "vivaldi";
  }
  if (userAgent.includes("firefox")) {
    return "firefox";
  }

  return "chromium";
}

/** Every known new tab URL, plus our own page (Firefox reports its moz-extension:// URL). */
export function getNewTabUrls(): Set<string> {
  return new Set([
    ...Object.values(BROWSER_CONFIG_MAP).flatMap((config) => config.newTabUrls),
    browser.runtime.getURL("newtab.html"),
  ]);
}

export class Store<T> {
  public readonly keyName: string;
  public readonly type: StoreType;
  private readonly storageEngine: browser.Storage.StorageArea;

  constructor(keyName: string, type: StoreType = StoreType.LOCAL) {
    this.keyName = keyName;
    this.type = type;
    this.storageEngine = type === StoreType.LOCAL ? browser.storage.local : browser.storage.session;
  }

  /**
   * Get data from storage.
   * @returns The stored data or undefined if not found.
   */
  public async get(): Promise<T | undefined> {
    const data = await this.storageEngine.get(this.keyName);
    return data[this.keyName] as T | undefined;
  }

  /**
   * Set data in storage.
   * @param data The data to store.
   * @returns true if successful.
   */
  public async set(data: T): Promise<boolean> {
    await this.storageEngine.set({ [this.keyName]: data });
    return true;
  }
}

export function logger(...args: unknown[]): void {
  console.log("\x1b[95m%s\x1b[0m", "Tabaru:", ...args);
}

/** Resolves to null when the service worker cannot be reached or its handler failed. */
export async function broadcastMsgToServiceWorker<A extends BackgroundAction>(
  message: BackgroundMessage<A>
): Promise<BackgroundResponse<A> | null> {
  try {
    return (await browser.runtime.sendMessage(message)) as BackgroundResponse<A>;
  } catch (err) {
    logger("Service worker not available:", err);
    return null;
  }
}

export function getShortcutsPageUrl(): string {
  return BROWSER_CONFIG_MAP[getBrowserKey()].shortcutsPageUrl;
}

export async function openSettingsPage(): Promise<void> {
  const url = browser.runtime.getURL("settings.html");
  try {
    await browser.tabs.create({ url });
  } catch (e) {
    logger("Error opening settings page", e);
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
