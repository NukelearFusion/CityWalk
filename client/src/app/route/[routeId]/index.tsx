import { useRouter } from 'expo-router';
import { RouteOverview } from '@/components/itinerary/route-overview';
import { ReadyRouteGate } from '@/components/itinerary/route-gate';
import { SaveIconButton } from '@/components/save-buttons';
import { useI18n } from '@/i18n';
import { placeHref } from '@/lib/browse';
import { routeStats } from '@/lib/route-stats';

/**
 * A ready-made route: figures, map and itinerary
 * (spec 4.1.3 – 4.1.7, 4.1.16 – 4.1.20).
 */
export default function RouteScreen() {
  const i18n = useI18n();
  const router = useRouter();

  return (
    <ReadyRouteGate>
      {(route, itinerary) => (
        <RouteOverview
          itinerary={itinerary}
          caption={route.city.name}
          summary={route.shortDescription}
          description={route.description}
          onStopPress={(stop) => router.push(placeHref(stop.id))}
          stats={routeStats(route.statistics, i18n)}
          topAction={<SaveIconButton routeId={route.id} />}
        />
      )}
    </ReadyRouteGate>
  );
}
