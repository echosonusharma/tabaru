import { Store } from '../../utils';
import { StoreType } from '../../types';
import type { NewTabSettings } from './types';

export const DEFAULT_NEW_TAB_SETTINGS: NewTabSettings = {
  activeProvider: 'picsum',
  solidColor: { color: '#0d1117' },
  gradient: { from: '#0d1117', to: '#1e1c14', angle: 135 },
  picsum: { seed: '', blur: 0, grayscale: false, refreshInterval: 60 },
  gameOfLife: { cellSize: 8, speed: 100, opacity: 0.6, density: 0.1, resetInterval: 5 },
  widgets: [
    { id: 'clock', type: 'clock', size: 3, showTime: true, showDate: true, format: '12h' },
  ],
};

export const newTabSettingsStore = new Store<NewTabSettings>('new_tab_settings', StoreType.LOCAL);

/** Loads settings, filling in fields that older versions did not store. */
export async function getNewTabSettings(): Promise<NewTabSettings> {
  const defaults = DEFAULT_NEW_TAB_SETTINGS;
  const stored: Partial<NewTabSettings> = (await newTabSettingsStore.get()) ?? {};
  return {
    activeProvider: stored.activeProvider ?? defaults.activeProvider,
    solidColor: { ...defaults.solidColor, ...stored.solidColor },
    gradient: { ...defaults.gradient, ...stored.gradient },
    picsum: { ...defaults.picsum, ...stored.picsum },
    gameOfLife: { ...defaults.gameOfLife, ...stored.gameOfLife },
    widgets: (stored.widgets ?? defaults.widgets).map((w) =>
      w.type === 'weather' ? { ...w, effectOverride: w.effectOverride ?? 'auto' } : w
    ),
  };
}
