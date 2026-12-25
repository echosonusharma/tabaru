export type WallpaperProviderId = 'solid_color' | 'gradient' | 'picsum' | 'game_of_life';
export type WeatherProviderId = 'open-meteo' | 'wttr';
export type TemperatureUnit = 'C' | 'F';
export type ClockFormat = '12h' | '24h';
export type WidgetType = 'greeting' | 'clock' | 'weather' | 'quick_access';

export interface GreetingWidgetConfig {
  id: string;
  type: 'greeting';
  size: number;
  name: string;
}

export interface ClockWidgetConfig {
  id: string;
  type: 'clock';
  size: number;
  showTime: boolean;
  showDate: boolean;
  format: ClockFormat;
}

export interface WeatherWidgetConfig {
  id: string;
  type: 'weather';
  size: number;
  provider: WeatherProviderId;
  city: string;
  unit: TemperatureUnit;
  showFeelsLike: boolean;
  showHumidity: boolean;
  enableEffects: boolean;
  effectOverride: EffectId | 'auto';
}

export interface QuickAccessWidgetConfig {
  id: string;
  type: 'quick_access';
  size: number;
}

export type WidgetConfig = GreetingWidgetConfig | ClockWidgetConfig | WeatherWidgetConfig | QuickAccessWidgetConfig;

export interface SolidColorSettings { color: string; }

export interface GradientSettings { from: string; to: string; angle: number; }

export interface PicsumSettings {
  seed: string;
  blur: number;
  grayscale: boolean;
  refreshInterval: number;
}

export interface GameOfLifeSettings {
  cellSize: number;      // px per cell
  speed: number;         // ms between generations
  opacity: number;       // 0..1 cell opacity
  density: number;       // 0..1 initial alive probability
  resetInterval: number; // minutes; 0 = never
}

export type EffectId = 'none' | 'rain' | 'storm' | 'snow' | 'fog' | 'stars';

export interface NewTabSettings {
  activeProvider: WallpaperProviderId;
  solidColor: SolidColorSettings;
  gradient: GradientSettings;
  picsum: PicsumSettings;
  gameOfLife: GameOfLifeSettings;
  widgets: WidgetConfig[];
}
