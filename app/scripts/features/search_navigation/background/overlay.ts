import browser from "webextension-polyfill";
import type { OverlayMessage } from "../../../types";
import { logger } from "../../../utils";
import { isOverlayEnabled } from "../stores";

function sendToTab(tabId: number, action: OverlayMessage["action"]): Promise<unknown> {
  const message: OverlayMessage = { action };
  return browser.tabs.sendMessage(tabId, message);
}

/** True when a popup was open and is now closing. */
async function closePopup(): Promise<boolean> {
  const message: OverlayMessage = { action: "closePopup" };
  try {
    return (await browser.runtime.sendMessage(message)) === true;
  } catch {
    // No popup is listening.
    return false;
  }
}

async function openPopup(): Promise<void> {
  try {
    await browser.action.setPopup({ popup: "popup.html" });
    await browser.action.openPopup();
  } catch (error) {
    logger("Failed to open popup:", error);
    await clearPopup();
  }
}

/** Without a popup set, clicking the toolbar icon opens settings. */
export async function clearPopup(): Promise<void> {
  await browser.action.setPopup({ popup: "" });
}

export async function toggleSearch(tabId: number): Promise<void> {
  if (await closePopup()) return;

  if (!(await isOverlayEnabled())) {
    await openPopup();
    return;
  }

  try {
    const wasOpen = await sendToTab(tabId, "closeSearchTab").catch(async () => {
      // Tab predates the extension's install or reload, so it has no live content script.
      await browser.scripting.executeScript({ target: { tabId }, files: ["scripts/content.js"] });
      return false;
    });
    if (!wasOpen) await sendToTab(tabId, "openSearch");
  } catch (error) {
    // Browser pages and stores do not allow content scripts.
    logger("Overlay unavailable, using popup:", error);
    await openPopup();
  }
}

/** Tab switches close the overlay through visibilitychange; window switches do not. */
export async function closeOverlaysOutsideWindow(windowId: number): Promise<void> {
  const activeTabs = await browser.tabs.query({ active: true });
  await Promise.allSettled(
    activeTabs.flatMap((tab) =>
      tab.id === undefined || tab.windowId === windowId ? [] : [sendToTab(tab.id, "closeSearchTab")]
    )
  );
}
