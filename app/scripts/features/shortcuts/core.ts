import browser from "webextension-polyfill";
import { getShortcutsPageUrl, logger } from "../../utils";

// Firefox 137+, not in the polyfill's types yet.
type CommandsWithSettings = typeof browser.commands & { openShortcutSettings?: () => Promise<void> };

/** Tabaru's own commands, without the browser's built-in toolbar action. */
export async function getAssignableCommands(): Promise<browser.Commands.Command[]> {
    const commands = await browser.commands.getAll();
    return commands.filter((c) => c.name && c.name !== "_execute_action" && c.name !== "_execute_browser_action");
}

export async function checkAndPromptShortcuts(): Promise<void> {
    try {
        const commands = await getAssignableCommands();
        if (commands.some((cmd) => !cmd.shortcut)) {
            // Cannot force set keys, prompt user by opening the extensions shortcut page
            await openShortcutSettings();
        }
    } catch (error) {
        logger(`Error checking shortcuts:`, error);
    }
}

export async function openShortcutSettings(): Promise<void> {
    const commands: CommandsWithSettings = browser.commands;
    try {
        // Firefox refuses to open about:addons through tabs.create.
        if (commands.openShortcutSettings) await commands.openShortcutSettings();
        else await browser.tabs.create({ url: getShortcutsPageUrl() });
    } catch (error) {
        logger("Error opening shortcut settings:", error);
    }
}
