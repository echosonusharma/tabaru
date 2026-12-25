import { h } from "preact";
import type { ComponentChildren } from "preact";

interface IconProps {
  className?: string;
}

function createIcon(size: number, strokeWidth: number, children: ComponentChildren) {
  return function Icon({ className }: IconProps) {
    return (
      <svg
        class={className}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width={strokeWidth}
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        {children}
      </svg>
    );
  };
}

export const SearchIcon = createIcon(16, 2, [
  <circle cx="11" cy="11" r="8" />,
  <line x1="21" y1="21" x2="16.65" y2="16.65" />,
]);

export const CommandIcon = createIcon(14, 2.5,
  <path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
);

export const HistoryIcon = createIcon(12, 2, [
  <path d="M3 3v5h5" />,
  <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />,
  <path d="M12 7v5l3 3" />,
]);

export const WindowIcon = createIcon(12, 2, [
  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />,
  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />,
]);
