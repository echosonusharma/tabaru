// Runs dist/chrome, or the build directory given as argument, in headless Chromium.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { launch, poll } from "./driver.mjs";

const extensionDir = resolve(process.argv[2] ?? "dist/chrome");
if (!existsSync(`${extensionDir}/manifest.json`)) {
  console.error(`No build in ${extensionDir}. Run: npm run build chrome`);
  process.exit(1);
}

const ROOT = `document.querySelector("[data-tabaru-container]")?.shadowRoot`;

/** Helpers shared by the scenarios, bound to one browser. */
function helpers(browser) {
  const inWorker = async (expression) => (await browser.worker()).eval(expression);
  const h = {
    inWorker,
    shortcut: (command) => inWorker(`chrome.commands.onCommand.dispatch(${JSON.stringify(command)})`),
    paths: () => inWorker(`chrome.tabs.query({}).then((tabs) =>
      tabs.filter((t) => t.url.startsWith("http")).map((t) => new URL(t.url).pathname))`),
    activeUrl: () => inWorker(`chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([t]) => t.url)`),
    activePath: async () => new URL(await h.activeUrl()).pathname,
    isOpen: (page) => page.eval(`!!${ROOT}?.activeElement`),
    text: (page) => page.eval(`${ROOT}?.querySelector(".body")?.innerText ?? ""`),
    titles: (page) => page.eval(`[...${ROOT}.querySelectorAll(".tab-title")].map((e) => e.textContent)`),
    async openOverlay(page) {
      await h.shortcut("open_and_close_search");
      await poll(() => h.isOpen(page), "the overlay to open");
      await poll(async () => /result/i.test(await h.text(page)), "the tab list");
    },
    async enter(page, text) {
      await page.type(text);
      await poll(() => page.eval(`${ROOT}.querySelector("input").value === ${JSON.stringify(text)}`), `"${text}"`);
      await page.press("Enter");
    },
    run: (page, commandKey, keyword) => page.eval(`chrome.runtime.sendMessage(${JSON.stringify({
      action: "executeCommand", data: { commandKey, keyword },
    })})`),
  };
  return h;
}

const scenarios = {
  async "overlay lists, ranks and switches tabs"(browser, h) {
    for (const path of ["/calendar", "/inventory"]) await browser.open(browser.url(path));
    const page = await browser.open(browser.url("/zebra"));

    await h.openOverlay(page);
    const text = await h.text(page);
    for (const path of ["/calendar", "/inventory", "/zebra"]) assert.ok(text.includes(path), text);
    await poll(() => page.eval(`[...${ROOT}.querySelectorAll(".tab-favicon")].some((i) => i.src.startsWith("data:"))`), "favicons");

    await h.shortcut("open_and_close_search");
    await poll(async () => !(await h.isOpen(page)), "the shortcut to close the overlay");

    await h.openOverlay(page);
    await page.type("invnetory");
    await poll(async () => (await h.titles(page))[0] === "Page /inventory", "the typo to rank /inventory first");
    await page.press("Escape");
    await poll(async () => !(await h.isOpen(page)), "Escape to close the overlay");

    await h.openOverlay(page);
    await page.type("calendar");
    await page.press("Enter");
    await poll(async () => (await h.activePath()) === "/calendar", "an immediate Enter to open the match");
  },

  async "tabs are listed after the service worker restarts"(browser, h) {
    await browser.open(browser.url("/alpha"));
    await browser.stopWorker();
    const popup = await browser.open(browser.extensionUrl("/popup.html"));
    await poll(() => popup.eval(`document.querySelector(".body").innerText.includes("/alpha")`), "tabs in the popup");
    assert.ok(await h.inWorker("true"));
  },

  async "a large tab list still loads"(browser, h) {
    await h.inWorker(`Promise.all(Array.from({ length: 80 }, (_, i) =>
      chrome.tabs.create({ url: "${browser.url("/bulk-")}" + i, active: false })))`);
    const page = await browser.open(browser.url("/front"));
    await h.openOverlay(page);
    await poll(async () => (await h.titles(page)).length >= 81, "81 tabs", 15000);
  },

  async "overlay replaces a stale one, keeps focus and copies on http pages"(browser, h) {
    const page = await browser.open(browser.url("/stale", "plain.test"));
    assert.equal(await page.eval("isSecureContext"), false);
    await poll(() => page.eval(`!document.querySelector("[data-tabaru-container]")`), "the stale overlay to go");

    await h.openOverlay(page);
    await page.eval(`document.addEventListener("copy", () => { window.copied = document.activeElement.value; })`);
    await h.enter(page, "6*7");
    await poll(() => page.eval(`window.copied === "42"`), "the result to be copied");
    await page.press("Escape");

    await h.openOverlay(page);
    await page.type("!");
    const point = await poll(() => page.eval(`(() => {
      const row = ${ROOT}.querySelector(".cmd-shortcut-badge")?.closest(".tab-item")?.getBoundingClientRect();
      return row && { x: row.x + 20, y: row.y + 10 };
    })()`), "command suggestions");
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page.send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    }
    await poll(() => page.eval(`${ROOT}.querySelector("input").value === "!s "`), "the clicked command");
    assert.equal(await page.eval(`${ROOT}.activeElement?.tagName`), "INPUT");
  },

  async "tab shortcuts"(browser, h) {
    for (const path of ["/a", "/b", "/c"]) await browser.open(browser.url(path));
    const expectActive = (path) => poll(async () => (await h.activePath()) === path, `${path} to be active`);
    await expectActive("/c");
    await h.shortcut("prev_tab");
    await expectActive("/b");
    await h.shortcut("next_tab");
    await expectActive("/c");
    await h.shortcut("move_tab_left");
    await poll(async () => (await h.paths()).join() === "/a,/c,/b", "/c to move left");
    await h.shortcut("kill_tab");
    await poll(async () => (await h.paths()).join() === "/a,/b", "/c to close");
  },

  async "sessions, duplicates and bulk close"(browser, h) {
    await browser.open(browser.url("/pinned"));
    const page = await browser.open(browser.url("/work"));
    await h.inWorker(`chrome.tabs.query({}).then((tabs) =>
      chrome.tabs.update(tabs.find((t) => t.url.endsWith("/pinned")).id, { pinned: true }))`);

    await h.openOverlay(page);
    await h.enter(page, "!sv demo");
    await poll(() => h.inWorker(`chrome.storage.local.get("savedSessions").then((s) => !!s.savedSessions?.demo)`), "the saved session");

    await h.openOverlay(page);
    await page.type("!op ");
    await poll(async () => (await h.titles(page)).includes("demo"), "the session picker");
    await page.press("ArrowDown");
    await page.press("Enter");
    await poll(() => h.inWorker(`chrome.windows.getAll({ populate: true }).then((windows) =>
      windows.length === 2 && windows.every((w) => w.tabs.some((t) => t.pinned && t.url.endsWith("/pinned"))))`),
      "the session to open with its pinned tab");

    const settings = await browser.open(browser.extensionUrl("/settings.html"));
    await h.run(settings, "d", "");
    await poll(async () => (await h.paths()).sort().join() === "/pinned,/work", "duplicates to close");
    assert.equal(await h.run(settings, "c", " "), false);
    assert.equal((await h.paths()).length, 2);
    await h.run(settings, "c", "PINNED");
    await poll(async () => (await h.paths()).join() === "/work", "matching tabs to close");
  },

  async "tab groups follow rules and leave pinned tabs alone"(browser, h) {
    await browser.open(browser.url("/pinned"));
    await h.inWorker(`chrome.tabs.query({}).then((tabs) =>
      chrome.tabs.update(tabs.find((t) => t.url.endsWith("/pinned")).id, { pinned: true }))`);
    await browser.open(browser.url("/one"));
    await h.inWorker(`chrome.storage.local.set({ tabGroupRules: [{ id: "r", pattern: "http://127.0.0.1/*", title: "Local" }] })`);
    await browser.open(browser.url("/two"));
    const groupedPaths = `chrome.tabs.query({}).then((tabs) =>
      tabs.filter((t) => t.groupId >= 0).map((t) => new URL(t.url).pathname).join())`;
    await poll(async () => (await h.inWorker(groupedPaths)) === "/one,/two", "both tabs to be grouped");
    assert.equal(await h.inWorker(`chrome.tabs.query({ pinned: true }).then((tabs) => tabs.length)`), 1);
    assert.deepEqual(await h.inWorker(`chrome.tabGroups.query({}).then((g) => g.map((x) => x.title))`), ["Local"]);
  },

  async "bookmarks, settings, updates and the new tab page"(browser, h) {
    await h.inWorker(`chrome.bookmarks.create({ title: "Zed book", url: "https://zed.test/" })`);
    const page = await browser.open(browser.url("/x"));
    await h.openOverlay(page);
    await page.type("!b zed");
    await poll(async () => (await h.titles(page))[0] === "Zed book", "the bookmark");

    const settings = await browser.open(browser.extensionUrl("/settings.html"));
    for (const section of ["shortcuts", "tab-groups", "new-tab", "about", "general"]) {
      await settings.eval(`location.hash = "${section}"`);
      await poll(() => settings.eval(`document.querySelector(".settings-nav-item.active") &&
        document.title !== "" && document.querySelector(".settings-content").innerText.length > 30`), section);
    }

    await h.inWorker(`chrome.storage.local.set({ searchTab: false, bookmarks: [1] })
      .then(() => chrome.runtime.onInstalled.dispatch({ reason: "update" }))`);
    await poll(() => h.inWorker(`chrome.storage.local.get().then((s) => !("bookmarks" in s))`), "old caches to be removed");
    assert.equal(await h.inWorker(`chrome.storage.local.get("searchTab").then((s) => s.searchTab)`), false);

    const newTab = await browser.open("chrome://newtab/");
    await poll(() => newTab.eval(`!!document.querySelector(".nt-page .nt-clock")`), "the new tab page");
  },
};

let failed = 0;
async function runScenario([name, scenario]) {
  const browser = await launch(extensionDir);
  try {
    // A fresh install opens the browser's shortcuts page; let it settle so it cannot steal focus later.
    await poll(() => helpers(browser).inWorker(`chrome.tabs.query({}).then((tabs) =>
      tabs.some((t) => t.url.startsWith("chrome://extensions")))`), "the first-run shortcuts page");
    await scenario(browser, helpers(browser));
    assert.deepEqual(browser.exceptions, []);
    console.log(`✔ ${name}`);
  } catch (error) {
    failed++;
    console.log(`✖ ${name}\n  ${error.message}`);
  } finally {
    await browser.close();
  }
}

// A few browsers at a time: fast, without starving slow machines into timeouts.
const queue = Object.entries(scenarios);
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length > 0) await runScenario(queue.shift());
}));

console.log(`${Object.keys(scenarios).length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
