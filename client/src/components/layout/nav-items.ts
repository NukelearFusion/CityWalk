import type { Translations } from '@/i18n';

export type NavIcon = 'home' | 'explore' | 'ai' | 'route' | 'saved';

export interface NavItem {
  /** Tab route name inside `app/(tabs)`; AI mode is a full-screen route instead. */
  name: 'index' | 'explore' | 'ai' | 'my-route' | 'saved';
  href: '/' | '/explore' | '/ai' | '/my-route' | '/saved';
  icon: NavIcon;
  label: (t: Translations) => string;
  /** Opens a screen over the tabs rather than switching tab. */
  overlay?: boolean;
}

/** One list for the bottom navigation. */
export const NAV_ITEMS: readonly NavItem[] = [
  { name: 'index', href: '/', icon: 'home', label: (t) => t.tabs.home },
  { name: 'explore', href: '/explore', icon: 'explore', label: (t) => t.tabs.explore },
  { name: 'ai', href: '/ai', icon: 'ai', label: (t) => t.tabs.ai, overlay: true },
  { name: 'my-route', href: '/my-route', icon: 'route', label: (t) => t.tabs.myRoute },
  { name: 'saved', href: '/saved', icon: 'saved', label: (t) => t.tabs.saved },
];

/** Whether a pathname belongs to a nav item: "/" only matches exactly. */
export function isActivePath(href: NavItem['href'], pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
