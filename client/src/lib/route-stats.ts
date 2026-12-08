import type { I18n } from '@/i18n';
import type { StatItem } from '@/components/route/stats-card';
import type { GeneratedRoute } from '@/types/api';
import { formatDistance, formatHours } from './format';

/** The four route figures: total time, distance on foot, stops, price per person. */
export function routeStats(statistics: GeneratedRoute['statistics'], i18n: I18n): StatItem[] {
  const { t, format } = i18n;
  return [
    { value: formatHours(statistics.totalDurationMinutes, i18n), label: t.trasa.inTotal },
    { value: formatDistance(statistics.distanceMeters, i18n), label: t.trasa.onFoot },
    { value: String(statistics.stopCount), label: t.trasa.stops },
    {
      value: format(t.units.approxCurrency, { value: statistics.estimatedCostPln }),
      label: t.trasa.perPersonStat,
    },
  ];
}
