import browser from "webextension-polyfill";
import { StoreType } from "../../../types";
import { getNewTabUrls, logger, Store } from "../../../utils";

interface SavedSessionTab {
  url: string;
  title?: string;
  pinned?: boolean;
}

interface SavedSession {
  tabs: SavedSessionTab[];
  savedAt: number;
}

const savedSessionsStore = new Store<Record<string, SavedSession>>("savedSessions", StoreType.LOCAL);

async function readSessions(): Promise<Map<string, SavedSession>> {
  return new Map(Object.entries((await savedSessionsStore.get()) ?? {}));
}

export async function saveSession(name: string): Promise<boolean> {
  const newTabUrls = getNewTabUrls();
  const openTabs = await browser.tabs.query({ lastFocusedWindow: true });
  const tabs = openTabs.flatMap(({ url, title, pinned }) =>
    url && !newTabUrls.has(url) ? [{ url, title, pinned }] : []
  );
  if (tabs.length === 0) return false;

  const sessions = await readSessions();
  sessions.set(name, { tabs, savedAt: Date.now() });
  return savedSessionsStore.set(Object.fromEntries(sessions));
}

export async function openSession(name: string): Promise<boolean> {
  const session = (await readSessions()).get(name);
  if (!session || session.tabs.length === 0) return false;

  // Tabs go in one by one: a single URL the browser refuses (Firefox blocks
  // about: and file:) would otherwise fail the whole window.
  const window = await browser.windows.create({});
  const placeholders = await browser.tabs.query({ windowId: window.id });

  let opened = 0;
  for (const { url, pinned } of session.tabs) {
    try {
      await browser.tabs.create({ windowId: window.id, url, pinned: !!pinned, active: opened === 0 });
      opened++;
    } catch (error) {
      logger(`Could not restore ${url}:`, error);
    }
  }

  if (opened > 0) {
    await browser.tabs.remove(placeholders.flatMap(({ id }) => (id === undefined ? [] : [id])));
  }
  return opened > 0;
}

/** Newest first. */
export async function listSavedSessions(): Promise<string[]> {
  return [...(await readSessions())].sort(([, a], [, b]) => b.savedAt - a.savedAt).map(([name]) => name);
}

export async function deleteSavedSession(name: string): Promise<boolean> {
  const sessions = await readSessions();
  if (!sessions.delete(name)) return false;
  return savedSessionsStore.set(Object.fromEntries(sessions));
}
