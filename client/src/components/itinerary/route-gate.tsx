import type { ReactNode } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Page } from '@/components/layout/page';
import { ErrorState, LoadingState } from '@/components/ui/state-view';
import { useRouteDetails } from '@/api/queries';
import { ApiError } from '@/api/client';
import { useI18n } from '@/i18n';
import { itineraryFromRoute } from '@/lib/itinerary';
import type { CuratedRoute } from '@/types/api';
import type { Itinerary } from '@/types/itinerary';

/**
 * Loads the ready-made route by stable ID and renders its
 * screen once it is there; loading and failure look the same on every
 * route sub-screen.
 */
export function ReadyRouteGate({
  children,
}: {
  children: (route: CuratedRoute, itinerary: Itinerary) => ReactNode;
}) {
  const { t } = useI18n();
  const { routeId } = useLocalSearchParams<{ routeId: string }>();
  const { data, isPending, error, refetch } = useRouteDetails(routeId ?? '');

  if (routeId && isPending) {
    return (
      <Page edgeTop>
        <LoadingState />
      </Page>
    );
  }

  if (!routeId || error || !data) {
    const missing = !routeId || (error instanceof ApiError && error.status === 404);
    return (
      <Page edgeTop>
        <ErrorState
          title={missing ? t.common.notFoundTitle : t.common.errorTitle}
          body={missing ? t.common.notFoundBody : t.common.errorBody}
          retryLabel={t.common.retry}
          onRetry={() => void refetch()}
        />
      </Page>
    );
  }

  return <>{children(data, itineraryFromRoute(data))}</>;
}
