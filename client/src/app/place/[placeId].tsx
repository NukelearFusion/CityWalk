import { View } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { usePlaceDetails } from '@/api/queries';
import { ApiError } from '@/api/client';
import { CategoryBadges } from '@/components/category-badges';
import { Page } from '@/components/layout/page';
import { StatsCard } from '@/components/route/stats-card';
import { IconButton } from '@/components/ui/icon-button';
import { ErrorState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { formatDuration } from '@/lib/format';
import { useTheme } from '@/theme';

/** Independent Place resource, including when opened directly without a route. */
export default function PlaceScreen() {
  const { placeId } = useLocalSearchParams<{ placeId: string }>();
  const { data: place, isPending, error, refetch } = usePlaceDetails(placeId ?? '');
  const router = useRouter();
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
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

  return (
    <Page edgeTop>
      <Stack.Screen options={{ title: place.name }} />
      <View style={{ gap: theme.spacing.xl, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        {backButton}
        <Text variant="display">{place.name}</Text>
        <CategoryBadges categoryIds={place.categoryIds} />
        {place.imageUrl ? (
          <Image source={{ uri: place.imageUrl }} accessibilityLabel={place.name} contentFit="cover"
            style={{ height: 300, width: '100%', borderRadius: theme.radius.lg }} />
        ) : null}
        <StatsCard items={[
          { value: formatDuration(place.visitDurationMinutes, i18n), label: t.place.visit },
          { value: place.estimatedCostPln === 0 ? t.route.free
            : format(t.units.approxCurrency, { value: place.estimatedCostPln }), label: t.place.cost },
        ]} />
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="heading">{t.place.address}</Text>
          <Text variant="body" color="textMuted">{place.address}</Text>
        </View>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="heading">{t.place.description}</Text>
          <Text variant="body">{place.description}</Text>
        </View>
      </View>
    </Page>
  );
}
