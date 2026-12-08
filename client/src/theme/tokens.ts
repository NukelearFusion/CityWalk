/**
 * Design tokens.
 *
 * Every visual value in the app comes from this file. Screens never hardcode a
 * colour or a pixel value, which is what keeps spacing rhythm and contrast
 * consistent across the whole product. On the web the same values are also
 * published as CSS custom properties (see `global-styles.web.tsx`).
 */

/** Gaps used by the design: 4/8/10/12/16/20 and larger section steps. */
export const spacing = {
  xs: 4,
  sm: 8,
  ms: 10,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 32,
  '4xl': 40,
  '5xl': 56,
  '6xl': 72,
} as const;

/**
 * Square corners everywhere. Only stop markers and step dots are round, and
 * they use `full`.
 */
export const radius = {
  sm: 0,
  md: 0,
  lg: 0,
  xl: 0,
  full: 999,
} as const;

/** Border widths: 2px for blocks and controls, 1.5px for price tags. */
export const borders = {
  thin: 1.5,
  base: 2,
  marker: 3,
} as const;

/**
 * Font families, as registered by `useFonts` in the root layout.
 *
 * Weight lives in the family name: Android ignores `fontWeight` for custom
 * fonts, so the variants below never set it.
 */
export const fonts = {
  regular: 'Onest_400Regular',
  medium: 'Onest_500Medium',
  semibold: 'Onest_600SemiBold',
  bold: 'Onest_700Bold',
  /** Headlines are Onest Bold too; kept as a role so screens read naturally. */
  display: 'Onest_700Bold',
} as const;

interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
}

/** -0.025em, the tracking of every headline. */
const tight = (size: number) => -0.025 * size;

/** Type scale. Sentence case everywhere, no italics, no uppercase. */
export const typography = {
  /** Home headline, 34/1.08. */
  displayXL: { fontFamily: fonts.bold, fontSize: 34, lineHeight: 37, letterSpacing: tight(34) },
  /** Planner steps, 30/1.12. */
  display: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 34, letterSpacing: tight(30) },
  /** Route title, 28/1.15. */
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 32, letterSpacing: tight(28) },
  /** Section heading, 18/700. */
  heading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  /** Card titles, 16/700. */
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  captionStrong: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  /** Field captions under figures ("in total", "on foot"). */
  label: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  /** Kept for screens that mark a context line above a title. */
  eyebrow: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  button: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
  /** Figures in stat strips. */
  stat: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },
} satisfies Record<string, TypeStyle>;

export type TypographyVariant = keyof typeof typography;

export interface ColorScheme {
  /** --paper: screen background. */
  background: string;
  /** --card: cards, sheets, inputs. */
  surface: string;
  /** Quiet fill inside a card ("Then …, 6 min walk"). */
  surfaceMuted: string;
  /** --line: inactive outlines and unfilled segments. */
  border: string;
  /** --ink: text, active outlines, primary buttons. */
  text: string;
  /** --muted: secondary text. */
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentPressed: string;
  onAccent: string;
  accentSoft: string;
  accentSoftText: string;
  cta: string;
  ctaPressed: string;
  onCta: string;
  /** Blue used for the current step and the active tab marker. */
  highlight: string;
  eyebrow: string;
  danger: string;
  dangerSoft: string;
  skeleton: string;
  headerGlass: string;
}

const ink = '#1A1D3D';

export const colors: ColorScheme = {
  background: '#ECEEE9',
  surface: '#FFFFFF',
  surfaceMuted: '#ECEEE9',
  border: '#C3C6D0',
  text: ink,
  textMuted: '#4D5272',
  textSubtle: '#4D5272',
  accent: ink,
  accentPressed: '#2C3060',
  onAccent: '#FFFFFF',
  accentSoft: '#E2E5FA',
  accentSoftText: ink,
  cta: ink,
  ctaPressed: '#2C3060',
  onCta: '#FFFFFF',
  highlight: '#2F45D8',
  eyebrow: '#4D5272',
  danger: '#B3261E',
  dangerSoft: '#F9E3E1',
  skeleton: '#DDE0DA',
  headerGlass: 'rgba(236, 238, 233, 0.92)',
};

/** Kind of place: strong colour for marks, light tint for the selected state. */
export const categoryColors = {
  sightseeing: { color: '#2F45D8', tint: '#E2E5FA' },
  food: { color: '#D23B22', tint: '#F8E0DA' },
  entertainment: { color: '#7B3FC4', tint: '#EDE3F8' },
  nature: { color: '#1A7F50', tint: '#DDEEE5' },
} as const;

export type CategoryKey = keyof typeof categoryColors;

/** Map palette. */
export const mapColors = {
  land: '#E2E5DD',
  park: '#CFE2D2',
  water: '#B9CCDA',
  street: '#FFFFFF',
} as const;

/** Pale fills standing in for photographs, one per kind of place. */
export const tiles = {
  sage: categoryColors.nature.tint,
  blush: categoryColors.food.tint,
  sand: categoryColors.entertainment.tint,
  stone: '#E2E5DD',
  mint: categoryColors.nature.tint,
} as const;

export type TileTone = keyof typeof tiles;

/** No shadows in this design; the names stay so components need no branches. */
export const elevation = {
  none: {},
  card: {},
  raised: {},
} as const;

/** Three speeds: colour change, movement, larger reveals. */
export const motion = {
  fast: 150,
  base: 250,
  slow: 400,
} as const;

/** Window widths at which the web layout changes. */
export const breakpoints = {
  tablet: 768,
  desktop: 1024,
} as const;

export const layout = {
  /** The app is one phone-width column, centred on wide screens. */
  maxWidth: 480,
  /** Top bar height on every screen. */
  topBar: 44,
  tabBar: 74,
  headerHeight: 0,
  headerHeightCompact: 0,
} as const;

/** Minimum touch target required by both iOS HIG and Material guidelines. */
export const HIT_SLOP_SIZE = 44;
