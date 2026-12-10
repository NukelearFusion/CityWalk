import type { I18n } from '@/i18n';
import type { ItineraryStop } from '@/types/itinerary';
import { formatHours } from './format';

/** "Food" — the stop's actual API categories. */
export function stopKind(stop: ItineraryStop, { t }: I18n): string | null {
  if (stop.categoryIds?.length) return stop.categoryIds.map((id) => t.apiCategories[id]).join(' · ');
  return null;
}

/** "Food · 40 min"; falls back to the description when no metadata exists. */
export function stopMeta(stop: ItineraryStop, i18n: I18n): string {
  const parts = [
    stopKind(stop, i18n),
    stop.visitMinutes !== undefined ? formatHours(stop.visitMinutes, i18n) : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : stop.description;
}

/** "Free", "~40 zł", or nothing when the cost is unknown. */
export function stopPrice(stop: ItineraryStop, { t, format }: I18n): string | undefined {
  if (stop.costPln === undefined) return undefined;
  return stop.costPln === 0
    ? t.route.free
    : format(t.units.approxCurrency, { value: stop.costPln });
}
