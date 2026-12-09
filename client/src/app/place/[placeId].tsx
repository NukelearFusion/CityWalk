import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePlaceDetails } from '@/api/queries';
import { ApiError } from '@/api/client';
import { PlaceDetails } from '@/components/itinerary/stop-screen';
import { stopFromPlace } from '@/lib/browse';
import { Page } from '@/components/layout/page';
import { IconButton } from '@/components/ui/icon-button';
import { ErrorState, LoadingState } from '@/components/ui/state-view';
import { useI18n } from '@/i18n';

/** Independent Place resource, including when opened directly without a route. */
export default function PlaceScreen() {
  const { placeId } = useLocalSearchParams<{ placeId: string }>();
  const { data: place, isPending, error, refetch } = usePlaceDetails(placeId ?? '');
  const router = useRouter();
  const i18n = useI18n();
  const { t } = i18n;
  const back = () => router.canGoBack() ? router.back() : router.replace('/explore');
  const backButton = <IconButton icon="chevron-back" accessibilityLabel={t.common.back} onPress={back} />;

  if (placeId && isPending) {
    return <Page edgeTop>{backButton}<LoadingState /></Page>;
  }
  if (!placeId || error || !place) {
    const unavailable = !placeId || (error instanceof ApiError && error.status === 404);
    return (
      <Page edgeTop>
        {backButton}
        <ErrorState
          title={unavailable ? t.place.unavailableTitle : t.common.errorTitle}
          body={unavailable ? t.place.unavailableBody : t.common.errorBody}
          retryLabel={t.common.retry} onRetry={() => void refetch()}
        />
      </Page>
    );
  }

  return <PlaceDetails stop={stopFromPlace(place, 1)} back={back} backLabel={t.common.back}
    eyebrow={place.categoryIds.map((id) => t.apiCategories[id]).join(' · ')} />;
}
