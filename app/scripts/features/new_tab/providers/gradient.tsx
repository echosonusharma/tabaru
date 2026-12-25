import { h } from 'preact';
import { ColorField } from '../fields';
import type { GradientSettings } from '../types';

export function GradientBackground({ settings }: { settings: GradientSettings }) {
  return (
    <div
      class="nt-background"
      style={{ background: `linear-gradient(${settings.angle}deg, ${settings.from}, ${settings.to})` }}
    />
  );
}

export function GradientSettingsUI({ settings, onChange }: {
  settings: GradientSettings;
  onChange: (s: GradientSettings) => void;
}) {
  return (
    <div class="nt-fields">
      <ColorField label="From color" value={settings.from} placeholder="#000000" onChange={(from) => onChange({ ...settings, from })} />
      <ColorField label="To color" value={settings.to} placeholder="#ffffff" onChange={(to) => onChange({ ...settings, to })} />
      <div class="nt-field">
        <label class="tg-label">Angle: {settings.angle}°</label>
        <input
          type="range"
          min="0"
          max="360"
          value={settings.angle}
          class="nt-range"
          onInput={(e) => onChange({ ...settings, angle: Number(e.currentTarget.value) })}
        />
      </div>
    </div>
  );
}
