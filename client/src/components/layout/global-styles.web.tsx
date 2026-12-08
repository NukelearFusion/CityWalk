import { useEffect } from 'react';
import { categoryColors, colors, fonts, mapColors } from '@/theme';

const STYLE_ID = 'trasa-global-styles';

/**
 * Document-level CSS that no component can express: the design tokens as CSS
 * custom properties, page background behind overscroll, the keyboard focus
 * ring, and the reduced-motion switch.
 */
const CSS = `
:root {
  --paper: ${colors.background};
  --card: ${colors.surface};
  --ink: ${colors.text};
  --muted: ${colors.textMuted};
  --line: ${colors.border};
  --sightseeing: ${categoryColors.sightseeing.color};
  --sightseeing-tint: ${categoryColors.sightseeing.tint};
  --food: ${categoryColors.food.color};
  --food-tint: ${categoryColors.food.tint};
  --going-out: ${categoryColors.entertainment.color};
  --going-out-tint: ${categoryColors.entertainment.tint};
  --parks: ${categoryColors.nature.color};
  --parks-tint: ${categoryColors.nature.tint};
  --map-land: ${mapColors.land};
  --map-park: ${mapColors.park};
  --map-water: ${mapColors.water};
  --map-street: ${mapColors.street};
}
html, body { background: var(--paper); }
::selection { background: var(--sightseeing-tint); }
.trasa-tiles { filter: grayscale(0.8) sepia(0.18) hue-rotate(45deg) brightness(1.06) contrast(0.82); }
.leaflet-container { font-family: ${fonts.regular}, system-ui, sans-serif; background: var(--map-land); }
:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
@keyframes trasa-run { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}
`;

export function GlobalStyles() {
  useEffect(() => {
    if (document.getElementById(STYLE_ID)) return;
    const element = document.createElement('style');
    element.id = STYLE_ID;
    element.textContent = CSS;
    document.head.appendChild(element);
  }, []);

  return null;
}
