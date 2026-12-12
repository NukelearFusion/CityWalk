import type { I18n } from '@/i18n';
import type { ItineraryStop } from '@/types/itinerary';

/** "Food" — the stop's actual API categories. */
export function stopKind(stop: ItineraryStop, { t }: I18n): string | null {
  if (stop.categoryIds?.length) return stop.categoryIds.map((id) => t.apiCategories[id]).join(' · ');
  return null;
}

/** "Free", "~40 zł", or nothing when the cost is unknown. */
export function stopPrice(stop: ItineraryStop, { t, format }: I18n): string | undefined {
  if (stop.costPln === undefined) return undefined;
  return stop.costPln === 0
    ? t.route.free
    : format(t.units.approxCurrency, { value: stop.costPln });
}
