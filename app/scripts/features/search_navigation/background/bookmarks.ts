import browser from "webextension-polyfill";
import type { BookmarkItem } from "../../../types";
import { browserFaviconUrl } from "../../../utils";

/** All bookmarks, newest first. */
export async function getBookmarks(): Promise<BookmarkItem[]> {
  const items: (BookmarkItem & { dateAdded: number })[] = [];

  const walk = (nodes: browser.Bookmarks.BookmarkTreeNode[], parentTitle?: string): void => {
    for (const node of nodes) {
      // Firefox separators carry a placeholder "data:" URL.
      if (node.url && node.type !== "separator") {
        items.push({
          id: node.id,
          title: node.title || node.url,
          url: node.url,
          favIconUrl: browserFaviconUrl(node.url),
          parentId: node.parentId,
          parentTitle,
          dateAdded: node.dateAdded ?? 0,
        });
      }
      if (node.children) walk(node.children, node.title || parentTitle);
    }
  };

  walk(await browser.bookmarks.getTree());
  return items.sort((a, b) => b.dateAdded - a.dateAdded);
}

export async function openBookmark(url: string): Promise<boolean> {
  await browser.tabs.create({ url });
  return true;
}
