import { useState, type ReactNode } from 'react';
import { Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { RouteActions } from '@/components/route/route-actions';
import { RouteOverview } from '@/components/itinerary/route-overview';
import { Page } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { EmptyState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { IconButton } from '@/components/ui/icon-button';
import { useLayout } from '@/hooks/use-layout';
import { navigateToRoot } from '@/lib/navigation';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { formatDistance, formatDuration } from '@/lib/format';
import { itineraryFromGeneratedRoute } from '@/lib/browse';
import { generationErrorMessage } from '@/lib/plan-copy';
import { useTheme } from '@/theme';
import type { Itinerary } from '@/types/itinerary';
import type { ViewableRoute } from '@/lib/route-snapshot';

export function PlannedRouteGate({ children }: {
  children: (plan: ViewableRoute, itinerary: Itinerary) => ReactNode;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const { plan, ready, startWizard } = usePlan();
  if (!ready) return <Page edgeTop><LoadingState /></Page>;
  if (!plan) {
    return (
      <Page edgeTop>
        <EmptyState icon="trail-sign-outline" title={t.myRoute.emptyTitle} body={t.myRoute.emptyBody}
          action={{ label: t.myRoute.cta, onPress: () => router.push(startWizard()) }} />
      </Page>
    );
  }
  return <>{children(plan, itineraryFromGeneratedRoute(plan))}</>;
}

/** The complete API result, with regeneration that preserves the current route on failure. */
export function PlannedRouteOverview() {
  const i18n = useI18n();
  const { t, format } = i18n;
  const theme = useTheme();
  const router = useRouter();
  const { regenerate, generating, failure, canRegenerate, generationRequest, historyWriteFailed, retryHistory, startWizard } = usePlan();
  const { isWide } = useLayout();
  const [excludeCurrent, setExcludeCurrent] = useState(true);

  return (
    <PlannedRouteGate>
      {(plan, itinerary) => (
        <RouteOverview
          leadingAction={isWide ? <IconButton icon="chevron-back" accessibilityLabel={t.common.goHome} onPress={() => navigateToRoot()} /> : undefined}
          itinerary={itinerary}
          eyebrow={format(t.plan.eyebrow, { city: plan.city.name })}
          headerActions={<RouteActions route={plan} request={generationRequest} busy={generating}
            onRegenerate={canRegenerate && !historyWriteFailed ? () => regenerate(excludeCurrent ? plan.stops.map(({ place }) => place.id) : []) : undefined} />}
          summary={'shortDescription' in plan ? plan.shortDescription : undefined}
          description={'description' in plan ? plan.description : undefined}
          imageUrl={'imageUrl' in plan ? plan.imageUrl : undefined}
          stats={[
            { value: formatDuration(plan.statistics.totalDurationMinutes, i18n), label: t.route.statDuration },
            { value: formatDistance(plan.statistics.distanceMeters, i18n), label: t.route.statWalking },
            { value: String(plan.statistics.stopCount), label: t.route.statStops },
            { value: format(t.units.approxCurrency, { value: plan.statistics.estimatedCostPln }), label: t.route.statCost },
            { value: formatDuration(plan.statistics.walkingDurationMinutes, i18n), label: t.route.statWalkingTime },
            { value: formatDuration(plan.statistics.visitDurationMinutes, i18n), label: t.route.statVisitTime },
          ]}
          accessory={
            <View style={{ gap: theme.spacing.md }}>
              {historyWriteFailed ? <>
                <Text color="danger" accessibilityRole="alert">{t.history.writeError}</Text>
                <Button label={t.common.retry} variant="outline" disabled={generating} onPress={() => void retryHistory()} />
              </> : null}
              {canRegenerate ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                    <Switch value={excludeCurrent} onValueChange={setExcludeCurrent} disabled={generating}
                      accessibilityLabel={t.plan.excludeCurrent}
                      trackColor={{ true: theme.colors.success, false: theme.colors.border }}
                      thumbColor={theme.colors.surface} />
                    <Text variant="body" style={{ flexShrink: 1 }}>{t.plan.excludeCurrent}</Text>
                  </View>
                  <Text variant="caption" color="textMuted">{t.plan.regenerationHint}</Text>
                </>
              ) : null}
              <Button label={t.plan.change} variant="outline" disabled={generating}
                onPress={() => router.push(startWizard(true))} />
              {failure ? (
                <Text variant="body" color="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
                  {generationErrorMessage(failure, i18n)} {t.plan.keepCurrent}
                </Text>
              ) : null}
            </View>
          }
        />
      )}
    </PlannedRouteGate>
  );
}
