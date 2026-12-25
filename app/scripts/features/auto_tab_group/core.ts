/// <reference types="chrome" />
import browser from 'webextension-polyfill';
import { StoreType, TabGroupRule, ManagedTabGroupMap, TabGroupColor } from '../../types';
import { Store, logger } from "../../utils";
import { normalizeUrlPattern, matchesUrlPattern, extractDomainFromPattern } from "./url_pattern";

// --- Tab Group Colors ---

export const TAB_GROUP_COLORS: TabGroupColor[] = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

export const TAB_GROUP_COLOR_HEX: Record<TabGroupColor, string> = {
  grey: '#5f6368',
  blue: '#1a73e8',
  red: '#d93025',
  yellow: '#f9ab00',
  green: '#1e8e3e',
  pink: '#e65590',
  purple: '#8430ce',
  cyan: '#007b83',
  orange: '#fa903e',
};

export function normalizeTabGroupRule(rule: TabGroupRule): TabGroupRule {
  const now = Date.now();
  const normalizedPattern = normalizeUrlPattern(rule.pattern);
  const normalizedTitle = rule.title?.trim();

  return {
    ...rule,
    pattern: normalizedPattern,
    title: normalizedTitle || undefined,
    color: rule.color,
    collapsed: !!rule.collapsed,
    enabled: rule.enabled !== false,
    createdAt: rule.createdAt ?? now,
    updatedAt: rule.updatedAt ?? now,
  };
}

export function normalizeTabGroupRules(rules: TabGroupRule[] | undefined | null): TabGroupRule[] {
  return (rules || []).map(normalizeTabGroupRule);
}

function randomTabGroupColor(): TabGroupColor {
  return TAB_GROUP_COLORS[Math.floor(Math.random() * TAB_GROUP_COLORS.length)];
}

// --- Stores ---
export const tabGroupRulesStore: Store<TabGroupRule[]> = new Store("tabGroupRules", StoreType.LOCAL);
const managedTabGroupsStore: Store<ManagedTabGroupMap> = new Store("managedTabGroups", StoreType.SESSION);

// --- Constants & Helpers ---
export const DOMAIN_RULE_EXAMPLES = [
  {
    pattern: 'https://example.com/*',
    description: 'Matches the main example.com domain on every path.',
  },
  {
    pattern: 'https://*.example.com/*',
    description: 'Matches example.com and any subdomain on every path.',
  },
  {
    pattern: 'https://*.example.com/specific_path',
    description: 'Matches a single exact path across example.com and its subdomains.',
  },
  {
    pattern: 'https://example.com/specific_path',
    description: 'Matches one exact path on the main example.com domain only.',
  },
  {
    pattern: '*://*.example.com/*',
    description: 'Matches both http and https across example.com and its subdomains.',
  },
  {
    pattern: 'https://*.example.com/specific_path/*',
    description: 'Matches a path prefix and anything below it on example.com subdomains.',
  },
] as const;

export function buildEmptyRuleDraft(): TabGroupRule {
  return {
    id: '',
    pattern: '',
    title: '',
    color: undefined,
    collapsed: false,
    enabled: true,
  };
}

// --- Background Logic ---

type TabGroup = chrome.tabGroups.TabGroup;

interface GroupableTab {
  id: number;
  url: string;
  windowId: number;
  groupId?: number;
}

/** Firefox builds have no tabGroups permission, so the API is absent there. */
function supportsTabGroups(): boolean {
  return typeof chrome !== "undefined" && !!chrome.tabGroups && typeof chrome.tabs?.group === "function";
}

/** Pinned tabs are excluded: Chrome silently unpins any tab that is put in a group. */
function toGroupableTab(tab: browser.Tabs.Tab): GroupableTab | null {
  if (tab.id === undefined || tab.windowId === undefined || !tab.url || tab.pinned) return null;
  return { id: tab.id, url: tab.url, windowId: tab.windowId, groupId: tab.groupId };
}

async function getGroupableTabs(): Promise<GroupableTab[]> {
  const tabs = await browser.tabs.query({});
  return tabs.map(toGroupableTab).filter((tab): tab is GroupableTab => tab !== null);
}

async function ungroupTabs(tabIds: number[]): Promise<void> {
  const [first, ...rest] = tabIds;
  if (first === undefined) return;
  try {
    await chrome.tabs.ungroup([first, ...rest]);
  } catch (e) {
    logger("Error ungrouping tabs:", e);
  }
}

async function getTabGroup(groupId: number): Promise<TabGroup | null> {
  try {
    return await chrome.tabGroups.get(groupId);
  } catch {
    // expected: the group was closed or dissolved
    return null;
  }
}

function getResolvedGroupTitle(rule: TabGroupRule): string {
  return rule.title || extractDomainFromPattern(rule.pattern);
}

function isManagedGroup(managedGroups: ManagedTabGroupMap, groupId: number | undefined): boolean {
  return (
    groupId !== undefined &&
    groupId >= 0 &&
    Object.values(managedGroups).some((windowGroups) => Object.values(windowGroups).includes(groupId))
  );
}

/**
 * Finds the group a rule already owns in a window. The managed map lives in session storage, so after
 * a browser restart or extension update it is empty; matching on title re-adopts the surviving group.
 */
async function findRuleGroup(managedGroups: ManagedTabGroupMap, rule: TabGroupRule, windowId: number): Promise<TabGroup | null> {
  const managedId = managedGroups[String(windowId)]?.[rule.id];
  if (managedId !== undefined) {
    const group = await getTabGroup(managedId);
    if (group?.windowId === windowId) return group;
  }

  const title = getResolvedGroupTitle(rule);
  const groups = await chrome.tabGroups.query({ windowId });
  return groups.find((group) => group.title === title && !isManagedGroup(managedGroups, group.id)) ?? null;
}

/**
 * Moves tabs into the rule's group in a window, creating it if needed, and records it in `managedGroups`.
 * An existing group keeps the user's title, colour and collapsed state unless `refresh` is set.
 */
async function groupTabsForRule(
  managedGroups: ManagedTabGroupMap,
  rule: TabGroupRule,
  windowId: number,
  tabs: GroupableTab[],
  refresh: boolean
): Promise<void> {
  try {
    const existingGroup = await findRuleGroup(managedGroups, rule, windowId);
    const [first, ...rest] = tabs.filter((tab) => !existingGroup || tab.groupId !== existingGroup.id).map((tab) => tab.id);

    let groupId = existingGroup?.id;
    if (first !== undefined) {
      groupId = await chrome.tabs.group({
        tabIds: [first, ...rest],
        ...(groupId !== undefined ? { groupId } : { createProperties: { windowId } }),
      });
    }
    if (groupId === undefined) return;

    managedGroups[String(windowId)] = { ...managedGroups[String(windowId)], [rule.id]: groupId };

    if (!existingGroup || refresh) {
      await chrome.tabGroups.update(groupId, {
        title: getResolvedGroupTitle(rule),
        color: rule.color || existingGroup?.color || randomTabGroupColor(),
        collapsed: !!rule.collapsed,
      });
    }
  } catch (e) {
    // One failing window (e.g. closed meanwhile) must not stop the others.
    logger("Error grouping tabs for rule:", e);
  }
}

function groupByWindow(tabs: GroupableTab[]): Map<number, GroupableTab[]> {
  const byWindow = new Map<number, GroupableTab[]>();
  for (const tab of tabs) {
    const bucket = byWindow.get(tab.windowId);
    if (bucket) bucket.push(tab);
    else byWindow.set(tab.windowId, [tab]);
  }
  return byWindow;
}

// Serializes all tab-group write operations so concurrent onCreated/onStartup
// events never race on a simultaneous read-modify-write of managedTabGroupsStore.
let _tabGroupOpQueue: Promise<unknown> = Promise.resolve();

function runWithTabGroupLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = _tabGroupOpQueue.catch(() => {}).then(() => fn());
  _tabGroupOpQueue = next.catch(() => {});
  return next;
}

async function getEnabledRules(): Promise<TabGroupRule[]> {
  return normalizeTabGroupRules(await tabGroupRulesStore.get()).filter((rule) => rule.enabled !== false);
}

function findMatchingRule(rules: TabGroupRule[], url: string): TabGroupRule | undefined {
  return rules.find((rule) => matchesUrlPattern(url, rule.pattern));
}

async function applyTabGroupRulesImpl(tabId: number): Promise<void> {
  try {
    const rules = await getEnabledRules();
    const managedGroups = (await managedTabGroupsStore.get()) ?? {};

    let current: browser.Tabs.Tab;
    try {
      // The event's snapshot may be stale by the time the queue reaches it.
      current = await browser.tabs.get(tabId);
    } catch {
      return; // tab closed meanwhile
    }
    const tab = toGroupableTab(current);
    if (!tab) return;

    const rule = findMatchingRule(rules, tab.url);
    if (rule) {
      await groupTabsForRule(managedGroups, rule, tab.windowId, [tab], false);
      await managedTabGroupsStore.set(managedGroups);
    } else if (isManagedGroup(managedGroups, tab.groupId)) {
      await ungroupTabs([tab.id]);
    }
  } catch (error) {
    logger("Error applying tab group rules:", error);
  }
}

export async function applyTabGroupRules(tab: browser.Tabs.Tab): Promise<void> {
  const tabId = tab.id;
  if (tabId === undefined || !supportsTabGroups()) return;
  return runWithTabGroupLock(() => applyTabGroupRulesImpl(tabId));
}

async function applyTabGroupRulesToAllTabsImpl(): Promise<void> {
  try {
    const [tabs, rules, storedGroups] = await Promise.all([
      getGroupableTabs(),
      getEnabledRules(),
      managedTabGroupsStore.get(),
    ]);
    const managedGroups = storedGroups ?? {};

    const tabsByRule = new Map<TabGroupRule, GroupableTab[]>();
    const tabsToUngroup: number[] = [];
    for (const tab of tabs) {
      const rule = findMatchingRule(rules, tab.url);
      if (rule) tabsByRule.set(rule, [...(tabsByRule.get(rule) ?? []), tab]);
      else if (isManagedGroup(managedGroups, tab.groupId)) tabsToUngroup.push(tab.id);
    }
    await ungroupTabs(tabsToUngroup);

    for (const [rule, ruleTabs] of tabsByRule) {
      for (const [windowId, windowTabs] of groupByWindow(ruleTabs)) {
        await groupTabsForRule(managedGroups, rule, windowId, windowTabs, true);
      }
    }

    // Drop entries for deleted rules, closed windows and dissolved groups.
    const liveGroupIds = new Set((await chrome.tabGroups.query({})).map((group) => group.id));
    const nextManagedGroups: ManagedTabGroupMap = {};
    for (const [windowId, windowGroups] of Object.entries(managedGroups)) {
      const live = Object.entries(windowGroups).filter(
        ([ruleId, groupId]) => liveGroupIds.has(groupId) && rules.some((rule) => rule.id === ruleId)
      );
      if (live.length > 0) nextManagedGroups[windowId] = Object.fromEntries(live);
    }
    await managedTabGroupsStore.set(nextManagedGroups);
  } catch (error) {
    logger("Error applying tab group rules to all tabs:", error);
  }
}

export async function applyTabGroupRulesToAllTabs(): Promise<void> {
  if (!supportsTabGroups()) return;
  return runWithTabGroupLock(applyTabGroupRulesToAllTabsImpl);
}

async function groupTabsForRuleNowImpl(ruleId: string): Promise<boolean> {
  try {
    const rule = (await getEnabledRules()).find((item) => item.id === ruleId);
    if (!rule) return false;

    const managedGroups = (await managedTabGroupsStore.get()) ?? {};
    const matchingTabs = (await getGroupableTabs()).filter((tab) => matchesUrlPattern(tab.url, rule.pattern));
    for (const [windowId, windowTabs] of groupByWindow(matchingTabs)) {
      await groupTabsForRule(managedGroups, rule, windowId, windowTabs, true);
    }

    await managedTabGroupsStore.set(managedGroups);
    return true;
  } catch (error) {
    logger("Error grouping tabs for rule now:", error);
    return false;
  }
}

export async function groupTabsForRuleNow(ruleId: string): Promise<boolean> {
  if (!supportsTabGroups()) return false;
  return runWithTabGroupLock(() => groupTabsForRuleNowImpl(ruleId));
}
