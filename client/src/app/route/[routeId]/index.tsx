import { Stack, useRouter } from 'expo-router';
import { RouteOverview } from '@/components/itinerary/route-overview';
import { ReadyRouteGate } from '@/components/itinerary/route-gate';
import { RouteActions } from '@/components/route/route-actions';
import { useI18n } from '@/i18n';
import { formatDistance, formatDuration } from '@/lib/format';
import { placeHref } from '@/lib/browse';

/**
 * A ready-made route: figures, map and itinerary
 * (spec 4.1.3 – 4.1.7, 4.1.16 – 4.1.20).
 */
export default function RouteScreen() {
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();

  return (
    <ReadyRouteGate>
      {(route, itinerary) => {
        const stats = [
          { value: formatDuration(route.statistics.totalDurationMinutes, i18n), label: t.route.statDuration },
          { value: formatDistance(route.statistics.distanceMeters, i18n), label: t.route.statWalking },
          { value: String(route.statistics.stopCount), label: t.route.statStops },
          { value: format(t.units.approxCurrency, { value: route.statistics.estimatedCostPln }), label: t.route.statCost },
          { value: formatDuration(route.statistics.walkingDurationMinutes, i18n), label: t.route.statWalkingTime },
          { value: formatDuration(route.statistics.visitDurationMinutes, i18n), label: t.route.statVisitTime },
        ];

        return (
          <>
            <Stack.Screen options={{ title: route.city.name }} />
            <RouteOverview
              itinerary={itinerary}
              eyebrow={format(t.route.eyebrow, { city: route.city.name })}
              summary={route.shortDescription}
              description={route.description}
              imageUrl={route.imageUrl}
              onStopPress={(stop) => router.push(placeHref(stop.id))}
              stats={stats}
              headerActions={<RouteActions route={route} />}
            />
          </>
        );
      }}
    </ReadyRouteGate>
  );
}
