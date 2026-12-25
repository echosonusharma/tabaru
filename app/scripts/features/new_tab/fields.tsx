import { h } from 'preact';

export function ColorField({ label, value, placeholder, onChange }: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (color: string) => void;
}) {
  return (
    <div class="nt-field">
      <label class="tg-label">{label}</label>
      <div class="nt-color-row">
        <input
          type="color"
          value={value}
          class="nt-color-input"
          onInput={(e) => onChange(e.currentTarget.value)}
        />
        <input
          type="text"
          value={value}
          class="tg-input nt-color-text"
          placeholder={placeholder}
          onInput={(e) => onChange(e.currentTarget.value)}
        />
      </div>
    </div>
  );
}

export function ToggleRow({ label, hint, checked, onChange }: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div class="settings-row">
      <div class="settings-row-text">
        <span class="settings-row-label">{label}</span>
        {hint && <span class="settings-row-hint">{hint}</span>}
      </div>
      <label class="toggle">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
        <span class="toggle-slider" />
      </label>
    </div>
  );
}
