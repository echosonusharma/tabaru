import { h } from 'preact';
import type { NewTabSettings, WallpaperProviderId } from './types';
import { SolidColorBackground, SolidColorSettingsUI } from './providers/solid_color';
import { GradientBackground, GradientSettingsUI } from './providers/gradient';
import { PicsumBackground, PicsumSettingsUI } from './providers/picsum';
import { GameOfLifeBackground, GameOfLifeSettingsUI } from './providers/game_of_life';

export const WALLPAPERS: { id: WallpaperProviderId; name: string }[] = [
  { id: 'picsum', name: 'Lorem Picsum (random images)' },
  { id: 'gradient', name: 'Gradient' },
  { id: 'solid_color', name: 'Solid Color' },
  { id: 'game_of_life', name: "Conway's Game of Life" },
];

export function WallpaperBackground({ settings, navOffset, paused }: {
  settings: NewTabSettings;
  navOffset: number;
  paused: boolean;
}) {
  switch (settings.activeProvider) {
    case 'solid_color': return <SolidColorBackground settings={settings.solidColor} />;
    case 'gradient': return <GradientBackground settings={settings.gradient} />;
    case 'picsum': return <PicsumBackground settings={settings.picsum} navOffset={navOffset} paused={paused} />;
    case 'game_of_life': return <GameOfLifeBackground settings={settings.gameOfLife} />;
  }
}

export function WallpaperSettings({ settings, onChange }: {
  settings: NewTabSettings;
  onChange: (next: NewTabSettings) => void;
}) {
  switch (settings.activeProvider) {
    case 'solid_color':
      return <SolidColorSettingsUI settings={settings.solidColor} onChange={(solidColor) => onChange({ ...settings, solidColor })} />;
    case 'gradient':
      return <GradientSettingsUI settings={settings.gradient} onChange={(gradient) => onChange({ ...settings, gradient })} />;
    case 'picsum':
      return <PicsumSettingsUI settings={settings.picsum} onChange={(picsum) => onChange({ ...settings, picsum })} />;
    case 'game_of_life':
      return <GameOfLifeSettingsUI settings={settings.gameOfLife} onChange={(gameOfLife) => onChange({ ...settings, gameOfLife })} />;
  }
}
