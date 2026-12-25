import { h } from 'preact';
import { ColorField } from '../fields';
import type { SolidColorSettings } from '../types';

export function SolidColorBackground({ settings }: { settings: SolidColorSettings }) {
  return <div class="nt-background" style={{ background: settings.color }} />;
}

export function SolidColorSettingsUI({ settings, onChange }: {
  settings: SolidColorSettings;
  onChange: (s: SolidColorSettings) => void;
}) {
  return <ColorField label="Color" value={settings.color} placeholder="#000000" onChange={(color) => onChange({ color })} />;
}
