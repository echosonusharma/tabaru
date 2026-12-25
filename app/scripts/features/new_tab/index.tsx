import { h, Fragment } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { newTabSettingsStore, getNewTabSettings } from './stores';
import { WALLPAPERS, WallpaperSettings } from './wallpapers';
import { ToggleRow } from './fields';
import type {
  NewTabSettings,
  WidgetConfig, WidgetType,
  GreetingWidgetConfig, ClockWidgetConfig, WeatherWidgetConfig,
} from './types';

const WIDGET_LABELS: Record<WidgetType, string> = {
  greeting: 'Greeting',
  clock: 'Clock',
  weather: 'Weather',
  quick_access: 'Quick Access',
};

const WIDGET_DESCRIPTIONS: Record<WidgetType, string> = {
  greeting: 'Time-based personal greeting.',
  clock: 'Current time and date.',
  weather: 'Current weather conditions.',
  quick_access: 'Top visited sites bar at the top of the page.',
};

const ALL_WIDGET_TYPES: WidgetType[] = ['greeting', 'clock', 'weather', 'quick_access'];

function defaultWidget(type: WidgetType): WidgetConfig {
  if (type === 'greeting') return { id: 'greeting', type: 'greeting', size: 3, name: '' };
  if (type === 'clock') return { id: 'clock', type: 'clock', size: 3, showTime: true, showDate: true, format: '24h' };
  if (type === 'quick_access') return { id: 'quick_access', type: 'quick_access', size: 3 };
  return { id: 'weather', type: 'weather', size: 3, provider: 'open-meteo', city: '', unit: 'C', showFeelsLike: true, showHumidity: true, enableEffects: true, effectOverride: 'auto' };
}

// ─── Widget settings panels ───────────────────────────────────────────────────

function GreetingWidgetSettings({ config, onChange }: { config: GreetingWidgetConfig; onChange: (c: WidgetConfig) => void }) {
  return (
    <div class="nt-field">
      <label class="tg-label">Name</label>
      <input
        type="text"
        class="tg-input"
        value={config.name}
        placeholder="leave empty to omit name"
        onInput={(e) => onChange({ ...config, name: e.currentTarget.value })}
      />
    </div>
  );
}

function ClockWidgetSettings({ config, onChange }: { config: ClockWidgetConfig; onChange: (c: WidgetConfig) => void }) {
  return (
    <Fragment>
      <ToggleRow
        label="Show time"
        checked={config.showTime}
        onChange={(checked) => onChange({ ...config, showTime: checked })}
      />
      <ToggleRow
        label="Show date"
        checked={config.showDate}
        onChange={(checked) => onChange({ ...config, showDate: checked })}
      />
      <div class="settings-row">
        <div class="settings-row-text"><span class="settings-row-label">Format</span></div>
        <div class="nt-format-toggle">
          <button class={`nt-format-btn${config.format === '24h' ? ' active' : ''}`} onClick={() => onChange({ ...config, format: '24h' })}>24h</button>
          <button class={`nt-format-btn${config.format === '12h' ? ' active' : ''}`} onClick={() => onChange({ ...config, format: '12h' })}>12h</button>
        </div>
      </div>
    </Fragment>
  );
}

function WeatherWidgetSettings({ config, onChange }: { config: WeatherWidgetConfig; onChange: (c: WidgetConfig) => void }) {
  return (
    <Fragment>
      <div class="nt-field">
        <label class="tg-label">Provider</label>
        <select class="nt-provider-select" value={config.provider}
          onChange={(e) => onChange({ ...config, provider: e.currentTarget.value === 'wttr' ? 'wttr' : 'open-meteo' })}>
          <option value="open-meteo">Open-Meteo (recommended)</option>
          <option value="wttr">wttr.in</option>
        </select>
      </div>
      <div class="nt-field">
        <label class="tg-label">City</label>
        <input type="text" class="tg-input" value={config.city} placeholder="auto-detect by IP"
          onInput={(e) => onChange({ ...config, city: e.currentTarget.value })} />
      </div>
      <div class="settings-row">
        <div class="settings-row-text"><span class="settings-row-label">Temperature unit</span></div>
        <div class="nt-format-toggle">
          <button class={`nt-format-btn${config.unit === 'C' ? ' active' : ''}`} onClick={() => onChange({ ...config, unit: 'C' })}>°C</button>
          <button class={`nt-format-btn${config.unit === 'F' ? ' active' : ''}`} onClick={() => onChange({ ...config, unit: 'F' })}>°F</button>
        </div>
      </div>
      <ToggleRow
        label="Show feels like"
        checked={config.showFeelsLike}
        onChange={(checked) => onChange({ ...config, showFeelsLike: checked })}
      />
      <ToggleRow
        label="Show humidity"
        checked={config.showHumidity}
        onChange={(checked) => onChange({ ...config, showHumidity: checked })}
      />
      <ToggleRow
        label="Weather effects"
        hint="Show shader effects based on current weather"
        checked={config.enableEffects}
        onChange={(checked) => onChange({ ...config, enableEffects: checked, effectOverride: 'auto' })}
      />
      {config.enableEffects && (
        <div class="nt-effect-picker">
          {(['auto', 'rain', 'storm', 'snow', 'fog', 'stars'] as const).map((e) => (
            <button
              key={e}
              class={`nt-effect-btn${config.effectOverride === e ? ' active' : ''}`}
              onClick={() => onChange({ ...config, effectOverride: e })}
            >
              {e === 'auto' ? 'Auto' : e === 'rain' ? 'Rain' : e === 'storm' ? 'Storm' : e === 'snow' ? 'Snow' : e === 'fog' ? 'Fog' : 'Stars'}
            </button>
          ))}
        </div>
      )}
    </Fragment>
  );
}

// ─── Icon buttons ─────────────────────────────────────────────────────────────

const IconUp = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="18 15 12 9 6 15" />
  </svg>
);

const IconDown = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const IconGear = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

const IconTrash = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14H6L5 6" />
    <path d="M10 11v6M14 11v6" />
    <path d="M9 6V4h6v2" />
  </svg>
);

// ─── NewTabIcon & NewTabSection ───────────────────────────────────────────────

export const NewTabIcon = () => (
  <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <polyline points="21 15 16 10 5 21" />
  </svg>
);

export function NewTabSection() {
  const [settings, setSettings] = useState<NewTabSettings | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    getNewTabSettings().then(setSettings).catch(console.error);
  }, []);

  const save = async (next: NewTabSettings) => {
    setSettings(next);
    await newTabSettingsStore.set(next);
  };

  // Saving before the stored settings load would overwrite them with defaults.
  if (!settings) return null;

  const wallpaperName = WALLPAPERS.find((w) => w.id === settings.activeProvider)?.name;

  const addWidget = (type: WidgetType) => {
    save({ ...settings, widgets: [...settings.widgets, defaultWidget(type)] });
  };

  const removeWidget = (id: string) => {
    if (expandedId === id) setExpandedId(null);
    save({ ...settings, widgets: settings.widgets.filter(w => w.id !== id) });
  };

  const moveWidget = (id: string, dir: -1 | 1) => {
    const idx = settings.widgets.findIndex(w => w.id === id);
    if (idx < 0) return;
    const next = [...settings.widgets];
    const swap = idx + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[idx], next[swap]] = [next[swap], next[idx]];
    save({ ...settings, widgets: next });
  };

  const updateWidget = (updated: WidgetConfig) => {
    save({ ...settings, widgets: settings.widgets.map(w => w.id === updated.id ? updated : w) });
  };

  const availableToAdd = ALL_WIDGET_TYPES.filter(t => !settings.widgets.some(w => w.type === t));

  return (
    <Fragment>
      <div class="settings-section-header">
        <h1 class="settings-section-title">New Tab</h1>
        <p class="settings-section-subtitle">Replace the browser new tab page with a custom background and clock.</p>
      </div>

      <div class="settings-group nt-bg-panel">
        <div class="nt-bg-header">
          <span class="tg-browser-title">Background</span>
          <select
            class="nt-provider-select"
            value={settings.activeProvider}
            onChange={(e) => {
              const picked = WALLPAPERS.find((w) => w.id === e.currentTarget.value);
              if (picked) save({ ...settings, activeProvider: picked.id });
            }}
          >
            {WALLPAPERS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div class="nt-provider-body">
          <span class="nt-provider-label">{wallpaperName}</span>
          <WallpaperSettings settings={settings} onChange={save} />
        </div>
      </div>

      <div class="nt-widgets-section">
        <div class="nt-widgets-header">
          <span class="tg-browser-title">Widgets</span>
          {availableToAdd.length > 0 && (
            <select
              class="nt-provider-select"
              value=""
              onChange={(e) => {
                const type = availableToAdd.find((t) => t === e.currentTarget.value);
                if (type) addWidget(type);
              }}
            >
              <option value="">Add widget...</option>
              {availableToAdd.map(t => <option key={t} value={t}>{WIDGET_LABELS[t]}</option>)}
            </select>
          )}
        </div>

        <div class="nt-widget-list">
          {settings.widgets.map((widget, idx) => {
            const expanded = expandedId === widget.id;
            return (
              <div key={widget.id} class="nt-widget-card">
                <div class="nt-widget-card-header">
                  <div class="nt-widget-card-info">
                    <div class="nt-widget-card-title">{WIDGET_LABELS[widget.type]}</div>
                    <div class="nt-widget-card-desc">{WIDGET_DESCRIPTIONS[widget.type]}</div>
                  </div>
                  <div class="nt-widget-card-actions">
                    <button
                      class="nt-widget-action-btn"
                      disabled={idx === 0}
                      onClick={() => moveWidget(widget.id, -1)}
                      title="Move up"
                    ><IconUp /></button>
                    <button
                      class="nt-widget-action-btn"
                      disabled={idx === settings.widgets.length - 1}
                      onClick={() => moveWidget(widget.id, 1)}
                      title="Move down"
                    ><IconDown /></button>
                    <button
                      class={`nt-widget-action-btn${expanded ? ' active' : ''}`}
                      onClick={() => setExpandedId(expanded ? null : widget.id)}
                      title="Settings"
                    ><IconGear /></button>
                    <button
                      class="nt-widget-action-btn nt-widget-action-btn-danger"
                      onClick={() => removeWidget(widget.id)}
                      title="Remove"
                    ><IconTrash /></button>
                  </div>
                </div>
                {expanded && (
                  <div class="nt-widget-settings">
                    <div class="nt-field">
                      <label class="tg-label">Size: {widget.size}</label>
                      <input
                        type="range" min="1" max="5" step="1" value={widget.size}
                        class="nt-range"
                        onInput={(e) => updateWidget({ ...widget, size: Number(e.currentTarget.value) })}
                      />
                    </div>
                    {widget.type === 'greeting' && <GreetingWidgetSettings config={widget} onChange={updateWidget} />}
                    {widget.type === 'clock' && <ClockWidgetSettings config={widget} onChange={updateWidget} />}
                    {widget.type === 'weather' && <WeatherWidgetSettings config={widget} onChange={updateWidget} />}
                  </div>
                )}
              </div>
            );
          })}
          {settings.widgets.length === 0 && (
            <div class="nt-widget-empty">No widgets added. Use "Add widget" above.</div>
          )}
        </div>
      </div>

    </Fragment>
  );
}
