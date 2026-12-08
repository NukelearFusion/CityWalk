import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { RouteOverview } from '@/components/itinerary/route-overview';
import { Page } from '@/components/layout/page';
import { SaveIconButton } from '@/components/save-buttons';
import { EmptyState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { itineraryFromGeneratedRoute } from '@/lib/browse';
import { generationErrorMessage } from '@/lib/plan-copy';
import { routeStats } from '@/lib/route-stats';
import type { Itinerary } from '@/types/itinerary';
import type { GeneratedRoute } from '@/types/api';

export function PlannedRouteGate({ children }: {
  children: (plan: GeneratedRoute, itinerary: Itinerary) => ReactNode;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { plan, ready } = usePlan();
  if (!ready) return <Page edgeTop><LoadingState /></Page>;
  if (!plan) {
    return (
      <Page edgeTop>
        <EmptyState icon="trail-sign-outline" title={t.myRoute.emptyTitle} body={t.myRoute.emptyBody}
          action={{ label: t.myRoute.cta, onPress: () => router.push('/plan/interests') }} />
      </Page>
    );
  }
  return <>{children(plan, itineraryFromGeneratedRoute(plan))}</>;
}

/** The planned route, with "another route" that keeps the current one on failure. */
export function PlannedRouteOverview() {
  const i18n = useI18n();
  const { t, format } = i18n;
  const { regenerate, generating, failure, canRegenerate } = usePlan();

  return (
    <PlannedRouteGate>
      {(plan, itinerary) => (
        <RouteOverview
          itinerary={itinerary}
          caption={format(t.trasa.madeFor, { city: plan.city.name })}
          stats={routeStats(plan.statistics, i18n)}
          topAction={<SaveIconButton />}
          secondary={
            canRegenerate
              ? {
                  icon: 'refresh',
                  label: generating ? t.plan.generating : t.trasa.another,
                  disabled: generating,
                  // Another route means other places: the current ones are excluded.
                  onPress: () => void regenerate(plan.stops.map(({ place }) => place.id)),
                }
              : undefined
          }
          accessory={
            failure ? (
              <Text variant="body" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
                {generationErrorMessage(failure, i18n)} {t.plan.keepCurrent}
              </Text>
            ) : null
          }
        />
      )}
    </PlannedRouteGate>
  );
}
