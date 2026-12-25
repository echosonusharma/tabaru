import { Fragment, h } from "preact";
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { CommandIcon, HistoryIcon, WindowIcon } from "../../icons";
import type { BookmarkItem, SearchableTab } from "../../types";
import { ActiveCommand, COMMAND_PREFIX, CommandMeta } from "./commands";
import { FaviconImg } from "./favicon_img";
import { toNavigationUrl } from "./navigation_url";
import type { Loadable } from "./use_search";

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "") || url;
  } catch {
    return url;
  }
}

/** Scrolls the element into view whenever it becomes the selected one. */
export function useScrollIntoView<E extends HTMLElement>(selected: boolean) {
  const ref = useRef<E>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [selected]);
  return ref;
}

function Row({ selected, className = "", style, onClick, children }: {
  selected: boolean;
  className?: string;
  style?: JSX.CSSProperties;
  onClick: () => void;
  children: ComponentChildren;
}) {
  const ref = useScrollIntoView<HTMLLIElement>(selected);
  return (
    <li ref={ref} onClick={onClick} style={style} className={`tab-item ${className}${selected ? " selected" : ""}`}>
      {children}
    </li>
  );
}

function StatusMessage({ status, what }: { status: "loading" | "failed"; what: string }) {
  return (
    <div className="no-results">
      {status === "loading" ? `Loading ${what}...` : `Could not load ${what}. Reload this page and try again.`}
    </div>
  );
}

export function TabResults({ tabs, selectedIndex, onSelect }: {
  tabs: Loadable<SearchableTab[]>;
  selectedIndex: number;
  onSelect: (tab: SearchableTab) => void;
}) {
  if (typeof tabs === "string") return <StatusMessage status={tabs} what="tabs" />;
  if (tabs.length === 0) return <div className="no-results">No open tabs</div>;

  return (
    <Fragment>
      <div className="tab-count">{tabs.length} result{tabs.length !== 1 ? "s" : ""}</div>
      <ul className="search-results">
        {tabs.map((tab, index) => (
          <Row
            key={tab.resultId}
            selected={index === selectedIndex}
            className={tab.source === "recent" ? "recent-tab" : tab.active ? "active-tab" : ""}
            onClick={() => onSelect(tab)}
          >
            <FaviconImg favIconUrl={tab.favIconUrl} />
            <div className="tab-info">
              <span className="tab-title">{tab.title}</span>
              <span className="tab-url">{extractDomain(tab.url)}</span>
            </div>
            {tab.source === "recent" && (
              <div className="history-badge" title="Recently closed tab">
                <HistoryIcon />
                <span>Recently Closed</span>
              </div>
            )}
            {tab.source === "open" && !tab.inCurrentWindow && (
              <div className="window-badge" title="In another window">
                <WindowIcon />
                <span>Other Window</span>
              </div>
            )}
          </Row>
        ))}
      </ul>
    </Fragment>
  );
}

export function CommandSuggestions({ commands, selectedIndex, onSelect }: {
  commands: readonly CommandMeta[];
  selectedIndex: number;
  onSelect: (command: CommandMeta) => void;
}) {
  return (
    <Fragment>
      <div className="tab-count">Available Commands</div>
      <ul className="search-results">
        {commands.map((command, index) => (
          <Row key={command.key} selected={index === selectedIndex} onClick={() => onSelect(command)}>
            <div className="command-panel-icon"><CommandIcon /></div>
            <div className="tab-info">
              <span className="tab-title">{command.label}</span>
              <span className="tab-url">{command.description}</span>
            </div>
            <kbd className="cmd-shortcut-badge">{COMMAND_PREFIX}{command.key}</kbd>
          </Row>
        ))}
      </ul>
    </Fragment>
  );
}

export function CommandPanel({ active, picks, selectedIndex, onPick, onDelete }: {
  active: ActiveCommand;
  picks: string[];
  selectedIndex: number;
  onPick: (keyword: string) => void;
  onDelete: (keyword: string) => void;
}) {
  const { command } = active;
  const keyword = active.keyword.trim();
  const canRun = keyword !== "" || !command.requiresKeyword;

  if (!canRun && picks.length === 0) {
    return (
      <div className="command-panel">
        <div className="command-panel-icon"><CommandIcon /></div>
        <div className="command-panel-info">
          <span className="command-panel-desc">{command.description}</span>
        </div>
        <span className="command-panel-hint">Type a keyword to continue</span>
      </div>
    );
  }

  let action = command.label;
  if (command.key === "s") action = toNavigationUrl(keyword) ? "Navigate to" : "Search the web for";

  return (
    <Fragment>
      {canRun && (
        <div className={`command-preview${selectedIndex >= 0 ? " command-preview-dimmed" : ""}`}>
          <div className="command-panel-icon"><CommandIcon /></div>
          <div className="command-preview-text">
            <span className="command-preview-action">{action}</span>
            <span className="command-preview-keyword">{keyword || command.description}</span>
          </div>
          <kbd className="command-preview-enter">↵</kbd>
        </div>
      )}
      {picks.length > 0 && (
        <Fragment>
          <div className="tab-count">{command.savedSessionPicker ? "Saved sessions" : "Recent"}</div>
          <ul className="search-results">
            {picks.map((pick, index) => (
              <Row key={pick} selected={index === selectedIndex} onClick={() => onPick(pick)}>
                <div className="command-recent-icon"><HistoryIcon /></div>
                <div className="tab-info">
                  <span className="tab-title">{pick}</span>
                </div>
                {command.savedSessionPicker && (
                  <button
                    type="button"
                    className="picker-delete"
                    title={`Delete "${pick}"`}
                    onClick={(e) => { e.stopPropagation(); onDelete(pick); }}
                  >×</button>
                )}
              </Row>
            ))}
          </ul>
        </Fragment>
      )}
    </Fragment>
  );
}

const FOLDER_HUES = [8, 42, 82, 140, 190, 215, 260, 310, 340];

function folderStyle(parentId = ""): JSX.CSSProperties {
  let hash = 0;
  for (let i = 0; i < parentId.length; i++) {
    hash = (hash * 31 + parentId.charCodeAt(i)) | 0;
  }
  return { "--folder-hue": FOLDER_HUES[Math.abs(hash) % FOLDER_HUES.length] };
}

/** Expects bookmarks of one folder to be adjacent. */
export function BookmarkResults({ bookmarks, selectedIndex, onSelect }: {
  bookmarks: Loadable<BookmarkItem[]>;
  selectedIndex: number;
  onSelect: (bookmark: BookmarkItem) => void;
}) {
  if (typeof bookmarks === "string") return <StatusMessage status={bookmarks} what="bookmarks" />;
  if (bookmarks.length === 0) return <div className="no-results">No bookmarks found</div>;

  return (
    <Fragment>
      <div className="tab-count">{bookmarks.length} bookmark{bookmarks.length !== 1 ? "s" : ""}</div>
      <ul className="search-results bookmark-list">
        {bookmarks.map((bookmark, index) => {
          const style = folderStyle(bookmark.parentId);
          const startsFolder = index === 0 || bookmarks[index - 1].parentId !== bookmark.parentId;
          return (
            <Fragment key={bookmark.id}>
              {startsFolder && (
                <li className="bookmark-folder-header" style={style}>
                  <span className="bookmark-folder-dot" />
                  <span className="bookmark-folder-name">{bookmark.parentTitle || "Bookmarks"}</span>
                  <span className="bookmark-folder-count">
                    {bookmarks.filter(({ parentId }) => parentId === bookmark.parentId).length}
                  </span>
                </li>
              )}
              <Row
                selected={index === selectedIndex}
                className="bookmark-item"
                style={style}
                onClick={() => onSelect(bookmark)}
              >
                <FaviconImg favIconUrl={bookmark.favIconUrl} />
                <div className="tab-info">
                  <span className="tab-title">{bookmark.title}</span>
                  <span className="tab-url">{extractDomain(bookmark.url)}</span>
                </div>
              </Row>
            </Fragment>
          );
        })}
      </ul>
    </Fragment>
  );
}
