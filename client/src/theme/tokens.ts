/**
 * Design tokens.
 *
 * Every visual value in the app comes from this file. Screens never hardcode a
 * colour or a pixel value, which is what keeps spacing rhythm and contrast
 * consistent across the whole product.
 */

/** 4pt spacing scale. Any gap in the UI is one of these steps. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 56,
  '6xl': 72,
} as const;

export const radius = {
  sm: 4,
  md: 6,
  lg: 8,
  xl: 24,
  full: 999,
} as const;

/**
 * Font families, as registered by `useFonts` in the root layout.
 *
 * Weight lives in the family name: Android ignores `fontWeight` for custom
 * fonts, so the variants below never set it.
 */
export const fonts = {
  display: 'Nunito_800ExtraBold',
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
} as const;

interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  textTransform?: 'uppercase';
}

/**
 * Type scale with fixed roles: Nunito carries headlines only, everything
 * the user reads or taps is set in the sans.
 */
export const typography = {
  /** Desktop hero headline. */
  displayXL: { fontFamily: fonts.display, fontSize: 52, lineHeight: 56, letterSpacing: -1 },
  display: { fontFamily: fonts.display, fontSize: 36, lineHeight: 38, letterSpacing: -0.5 },
  categoryTitle: { fontFamily: fonts.display, fontSize: 26, lineHeight: 30 },
  sectionTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 26 },
  screenTitle: { fontFamily: fonts.display, fontSize: 32, lineHeight: 34, letterSpacing: -0.3 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 30, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.display, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  /** Small uppercase field label ("CITY", "BUDGET"). */
  label: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  /** Terracotta kicker above a headline ("YOUR ROUTE · POZNAŃ"). */
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  button: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20 },
} satisfies Record<string, TypeStyle>;

export type TypographyVariant = keyof typeof typography;

export interface ColorScheme {
  /** Screen background: warm paper. */
  background: string;
  /** Cards, sheets, inputs. */
  surface: string;
  /** Info panels and quiet fills ("Plan summary", "Next: …"). */
  surfaceMuted: string;
  /** Hairlines and outlines. */
  border: string;
  text: string;
  textMuted: string;
  /** Brand red: primary buttons, active states, the route path. */
  accent: string;
  accentPressed: string;
  onAccent: string;
  /** Soft red fill for selected cards and soft badges. */
  accentSoft: string;
  /** Terracotta text on light backgrounds (kickers, progress labels). */
  eyebrow: string;
  /** Secondary green for completion and positive feedback. */
  success: string;
  danger: string;
  dangerSoft: string;
  skeleton: string;
  /** Translucent header background on the web. */
  headerGlass: string;
  scrim: string;
}

export const colors: ColorScheme = {
  background: '#FAF9F6',
  surface: '#FFFFFF',
  surfaceMuted: '#EAE7E1',
  border: '#D9D4CA',
  text: '#292929',
  // Slightly darkened from #77746E for AA contrast on warm paper.
  textMuted: '#74716B',
  accent: '#AD4034',
  accentPressed: '#8F3027',
  onAccent: '#FFFFFF',
  accentSoft: '#F4E7E3',
  eyebrow: '#AD4034',
  success: '#278253',
  danger: '#B3261E',
  dangerSoft: '#F9E3E1',
  skeleton: '#EAE7E1',
  headerGlass: 'rgba(250, 249, 246, 0.94)',
  scrim: 'rgba(41, 41, 41, 0.35)',
};

/** Category accents from the reference; brick red remains the route/action color. */
export const categoryPalette = {
  sightseeing: { ink: '#4768A6', marker: '#4768A6', surface: '#E8EDF6' },
  food: { ink: '#8F5420', marker: '#9E5C24', surface: '#F5EBDF' },
  entertainment: { ink: '#8655A3', marker: '#8655A3', surface: '#F0E9F6' },
  nature: { ink: '#278253', marker: '#278253', surface: '#E8F1EB' },
} as const;

/** Neutral architectural tones, one per kind of place. */
export const tiles = {
  sage: '#EAE7E1',
  blush: '#EEDDD6',
  sand: '#E4DFD5',
  stone: '#D9D4CA',
  mint: '#E3E7DE',
} as const;

export type TileTone = keyof typeof tiles;

/**
 * Elevation. iOS gets a soft shadow, Android uses its own elevation model —
 * both are expressed here so components never branch on platform themselves.
 */
export const elevation = {
  none: {},
  card: {
    shadowColor: '#292929',
    shadowOpacity: 0.02,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  floating: {
    shadowColor: '#292929', shadowOpacity: 0.14, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  raised: {
    shadowColor: '#292929',
    shadowOpacity: 0.14,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
} as const;

/** Three speeds: colour change, movement, larger reveals. */
export const motion = {
  fast: 150,
  base: 250,
  slow: 400,
} as const;

/** Window widths at which the web layout changes. Native always uses `phone`. */
export const breakpoints = {
  tablet: 768,
  desktop: 1024,
} as const;

export const layout = {
  /** Content column on wide screens. */
  maxWidth: 1200,
  headerHeight: 76,
  headerHeightCompact: 62,
} as const;

/** Minimum touch target required by both iOS HIG and Material guidelines. */
export const HIT_SLOP_SIZE = 44;
