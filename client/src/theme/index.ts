import {
  borders,
  categoryColors,
  colors,
  elevation,
  fonts,
  mapColors,
  motion,
  radius,
  spacing,
  tiles,
  typography,
  type ColorScheme,
} from './tokens';

export interface Theme {
  colors: ColorScheme;
  categoryColors: typeof categoryColors;
  mapColors: typeof mapColors;
  spacing: typeof spacing;
  radius: typeof radius;
  borders: typeof borders;
  typography: typeof typography;
  elevation: typeof elevation;
  tiles: typeof tiles;
  fonts: typeof fonts;
  motion: typeof motion;
}

/** The design is light only, so the app does not follow the OS dark mode. */
const theme: Theme = {
  colors,
  categoryColors,
  mapColors,
  spacing,
  radius,
  borders,
  typography,
  elevation,
  tiles,
  fonts,
  motion,
};

/** Kept as a hook so a second scheme could be added without touching consumers. */
export function useTheme(): Theme {
  return theme;
}

export { theme };
export * from './tokens';
