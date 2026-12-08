import { spacing } from '@/theme';

export type Breakpoint = 'phone' | 'tablet' | 'desktop';

export interface Layout {
  breakpoint: Breakpoint;
  /** Always false: the app is a phone-width column on every screen size. */
  isWide: boolean;
  isDesktop: boolean;
  /** Horizontal padding of the content column. */
  gutter: number;
}

const PHONE: Layout = { breakpoint: 'phone', isWide: false, isDesktop: false, gutter: spacing.xl };

/**
 * Layout decisions for a screen.
 *
 * The design is a single phone column: on wide web screens the root layout
 * centres it at 480px instead of switching to a desktop arrangement, so every
 * screen always lays out as on a phone.
 */
export function useLayout(): Layout {
  return PHONE;
}
