import { Fragment, h } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { CommandIcon, SearchIcon } from "../../icons";
import type { BookmarkItem, SearchableTab } from "../../types";
import { broadcastMsgToServiceWorker } from "../../utils";
import { COMMAND_PREFIX, CommandMeta, isCommandKey } from "./commands";
import { BookmarkResults, CommandPanel, CommandSuggestions, TabResults, useScrollIntoView } from "./results";
import { SearchView, useSearch } from "./use_search";

function KeyboardHints({ view }: { view: SearchView }) {
  if (view.mode === "suggest") {
    return (
      <div className="keyboard-hint">
        <span><kbd>↑</kbd> <kbd>↓</kbd> pick command</span>
        <span><kbd>space</kbd> or <kbd>↵</kbd> select</span>
      </div>
    );
  }

  const takesKeyword = view.mode !== "command" || view.active.command.requiresKeyword;
  const enterLabel = view.mode !== "command" ? "open" : takesKeyword ? "execute" : "run";
  return (
    <div className="keyboard-hint">
      {takesKeyword && <span><kbd>↑</kbd> <kbd>↓</kbd> {view.mode === "command" ? "history" : "navigate"}</span>}
      <span><kbd>↵</kbd> {enterLabel}</span>
      <span><kbd>esc</kbd> close</span>
      {view.mode === "tabs" && <span><kbd>!</kbd> commands</span>}
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard API on http pages, and sites can block it by policy.
    const previousFocus = document.activeElement;
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.cssText = "position:fixed;opacity:0";
    document.documentElement.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus();
    return copied;
  }
}

function MathRow({ expr, display, selected, copied, onCopy }: {
  expr: string;
  display: string;
  selected: boolean;
  copied: boolean;
  onCopy: () => void;
}) {
  const ref = useScrollIntoView<HTMLDivElement>(selected);
  return (
    <div ref={ref} className={`math-result${selected ? " selected" : ""}`} onClick={onCopy} title="Click to copy">
      <span className="math-result-icon">=</span>
      <span className="math-result-expr">{expr}</span>
      <span className="math-result-eq"> = </span>
      <span className="math-result-value">{display}</span>
      {copied && <span className="math-result-copied">Copied!</span>}
    </div>
  );
}

export function SearchApp({ onClose }: { onClose: () => void }) {
  const { query, view, selectedIndex, setQuery, moveSelection, deleteSavedSession } = useSearch();
  const [hasNavigated, setHasNavigated] = useState(false);
  const [copiedResult, setCopiedResult] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    if (copiedResult === null) return;
    const timer = setTimeout(() => setCopiedResult(null), 1500);
    return () => clearTimeout(timer);
  }, [copiedResult]);

  // Messages go out before onClose: closing the popup destroys its JS context.
  const openTab = (tab: SearchableTab) => {
    if (tab.source === "recent") {
      broadcastMsgToServiceWorker({ action: "restoreRecentlyClosed", data: { sessionId: tab.sessionId } });
    } else {
      broadcastMsgToServiceWorker({ action: "switchToTab", data: { tabId: tab.tabId, windowId: tab.windowId } });
    }
    onClose();
  };

  const openBookmark = ({ url }: BookmarkItem) => {
    broadcastMsgToServiceWorker({ action: "openBookmark", data: { url } });
    onClose();
  };

  const runCommand = (commandKey: string, keyword: string) => {
    broadcastMsgToServiceWorker({ action: "executeCommand", data: { commandKey, keyword } });
    onClose();
  };

  const selectCommand = ({ key, requiresKeyword }: CommandMeta) =>
    setQuery(`${COMMAND_PREFIX}${key}${requiresKeyword ? " " : ""}`);

  const copyResult = async (display: string) => {
    if (await copyText(display)) setCopiedResult(display);
    inputRef.current?.focus();
  };

  const activateSelection = () => {
    switch (view.mode) {
      case "tabs": {
        if (!query.trim() && !hasNavigated) {
          onClose();
        } else if (view.math && selectedIndex === 0) {
          copyResult(view.math.display);
        } else if (typeof view.tabs !== "string") {
          const tab = view.tabs[selectedIndex - (view.math ? 1 : 0)];
          if (tab) openTab(tab);
        }
        break;
      }
      case "suggest": {
        const command = view.commands[selectedIndex];
        if (command) selectCommand(command);
        break;
      }
      case "bookmarks": {
        const bookmark = typeof view.bookmarks === "string" ? undefined : view.bookmarks[selectedIndex];
        if (bookmark) openBookmark(bookmark);
        break;
      }
      case "command": {
        const { command, keyword } = view.active;
        const chosen = view.picks[selectedIndex] ?? keyword.trim();
        if (chosen || !command.requiresKeyword) runCommand(command.key, chosen);
        break;
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    // Enter and arrows belong to the IME while it is composing.
    if (e.isComposing) return;

    switch (e.key) {
      case "Escape":
        onClose();
        break;
      case "ArrowDown":
      case "ArrowUp":
        e.preventDefault();
        setHasNavigated(true);
        moveSelection(e.key === "ArrowDown" ? 1 : -1);
        break;
      case "Enter":
        e.preventDefault();
        activateSelection();
        break;
      case " ":
        // With a full key typed (`!c`), the space itself activates the command.
        if (view.mode === "suggest" && view.commands.length > 0 && !isCommandKey(query.slice(COMMAND_PREFIX.length))) {
          e.preventDefault();
          activateSelection();
        }
        break;
    }
  };

  const isCommand = view.mode === "command" || view.mode === "bookmarks";
  const HeaderIcon = isCommand ? CommandIcon : SearchIcon;

  return (
    <div id="tabaru-content">
      <div className="header">
        <HeaderIcon className="search-icon" />
        <input
          ref={inputRef}
          type="text"
          className={`search-input${isCommand ? " command-active" : ""}`}
          placeholder="Search tabs, or type ! for commands..."
          value={query}
          onInput={(e) => {
            const input = e.currentTarget;
            setQuery(input.value);
            setHasNavigated(false);
          }}
          onKeyDown={handleKeyDown}
        />
        <button className="close-button" onClick={onClose}>×</button>
      </div>

      {/* Clicking a row must not take focus from the input, or the keyboard stops working. */}
      <div className="body" onMouseDown={(e) => e.preventDefault()}>
        {view.mode === "bookmarks" && (
          <BookmarkResults bookmarks={view.bookmarks} selectedIndex={selectedIndex} onSelect={openBookmark} />
        )}
        {view.mode === "command" && (
          <CommandPanel
            active={view.active}
            picks={view.picks}
            selectedIndex={selectedIndex}
            onPick={(keyword) => setQuery(`${COMMAND_PREFIX}${view.active.command.key} ${keyword}`)}
            onDelete={deleteSavedSession}
          />
        )}
        {view.mode === "suggest" && (
          <CommandSuggestions commands={view.commands} selectedIndex={selectedIndex} onSelect={selectCommand} />
        )}
        {view.mode === "tabs" && (
          <Fragment>
            {view.math && (
              <MathRow
                expr={view.math.expr}
                display={view.math.display}
                selected={selectedIndex === 0}
                copied={copiedResult === view.math.display}
                onCopy={() => view.math && copyResult(view.math.display)}
              />
            )}
            <TabResults
              tabs={view.tabs}
              selectedIndex={selectedIndex - (view.math ? 1 : 0)}
              onSelect={openTab}
            />
          </Fragment>
        )}
      </div>

      <KeyboardHints view={view} />
    </div>
  );
}
