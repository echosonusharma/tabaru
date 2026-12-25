import { h } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import browser from 'webextension-polyfill';
import { newTabSettingsStore, DEFAULT_NEW_TAB_SETTINGS, getNewTabSettings } from './stores';
import { WallpaperBackground } from './wallpapers';
import { ClockWidget } from './widgets/clock';
import { GreetingWidget } from './widgets/greeting';
import { WeatherWidget } from './widgets/weather';
import { QuickAccessBar } from './widgets/quick_access';
import { readNavOffset, writeNavOffset } from './providers/picsum';
import { EffectsCanvas } from './effects';
import { themeStore, getTheme, applyRootTheme } from '../theme';
import type { NewTabSettings, EffectId } from './types';

const SCALES = [0.65, 0.8, 1.0, 1.2, 1.5];

// Settings are saved on every keystroke; without a delay, typing a city or an
// image seed would send one network request per character from every open page.
const SETTINGS_DEBOUNCE_MS = 400;

function loadTheme(): void {
  themeStore.get().then((id) => applyRootTheme(getTheme(id))).catch(console.error);
}

export function NewTabPage() {
  // null until loaded: rendering defaults first would request a photo even when
  // another background is selected.
  const [settings, setSettings] = useState<NewTabSettings | null>(null);
  const [navOffset, setNavOffset] = useState(readNavOffset);
  const [paused, setPaused] = useState(false);
  const [weatherEffect, setWeatherEffect] = useState<EffectId>('none');

  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const loadSettings = () => {
      getNewTabSettings().then(setSettings).catch((e) => {
        console.error('Failed to load new tab settings:', e);
        setSettings((current) => current ?? DEFAULT_NEW_TAB_SETTINGS);
      });
    };
    const handler = (changes: Record<string, browser.Storage.StorageChange>, area: string) => {
      if (area !== 'local') return;
      if (changes[themeStore.keyName]) loadTheme();
      if (changes[newTabSettingsStore.keyName]) {
        clearTimeout(debounce);
        debounce = setTimeout(loadSettings, SETTINGS_DEBOUNCE_MS);
      }
    };

    loadSettings();
    loadTheme();
    browser.storage.onChanged.addListener(handler);
    return () => {
      clearTimeout(debounce);
      browser.storage.onChanged.removeListener(handler);
    };
  }, []);

  const navigate = (step: 1 | -1) => {
    const next = navOffset + step;
    writeNavOffset(next);
    setNavOffset(next);
  };

  if (!settings) return <div class="nt-page" />;

  return (
    <div class="nt-page">
      <WallpaperBackground settings={settings} navOffset={navOffset} paused={paused} />
      <div class="nt-overlay" />
      <EffectsCanvas effect={weatherEffect} />
      <div class="nt-content">
        {settings.widgets.map((widget) => (
          <div
            key={widget.id}
            class={`nt-widget-wrap${widget.type === 'quick_access' ? ' nt-widget-wrap--qa' : ''}`}
            style={{ transform: `scale(${SCALES[widget.size - 1] ?? 1})` }}
          >
            {widget.type === 'greeting' && <GreetingWidget config={widget} />}
            {widget.type === 'clock' && <ClockWidget config={widget} />}
            {widget.type === 'weather' && (
              <WeatherWidget
                config={widget}
                onEffectChange={setWeatherEffect}
              />
            )}
            {widget.type === 'quick_access' && <QuickAccessBar />}
          </div>
        ))}
      </div>
      {settings.activeProvider === 'picsum' && (
        <div class="nt-nav-controls">
          <button class="nt-nav-btn" onClick={() => navigate(-1)} title="Previous">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <button class="nt-nav-btn" onClick={() => setPaused(p => !p)} title={paused ? 'Resume' : 'Pause'}>
            {paused
              ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
              : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
            }
          </button>
          <button class="nt-nav-btn" onClick={() => navigate(1)} title="Next">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
