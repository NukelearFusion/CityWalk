import { View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WizardLayout } from '@/components/plan/wizard-layout';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { Tile } from '@/components/ui/tile';
import { useCities } from '@/api/queries';
import { useSelectedCity } from '@/context/city';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { cityTone } from '@/lib/tone';
import { useTheme } from '@/theme';

/** Planner step 1: the city. */
export default function PlanCityStep() {
  const theme = useTheme();
  const { t, plural } = useI18n();
  const router = useRouter();
  const { setSlug } = useSelectedCity();
  const { preferences, setCityId } = usePlan();
  const cities = useCities();
  const selectedCity = cities.data?.find((city) => city.id === preferences.cityId);

  return (
    <WizardLayout
      step={1}
      title={t.plan.cityTitle}
      subtitle={t.plan.citySubtitle}
      action={{ label: t.plan.continue, onPress: () => router.push('/plan/interests'),
        disabled: !selectedCity || cities.isPending || cities.isError }}
    >
      {cities.isPending ? (
        <LoadingState />
      ) : cities.error ? (
        <ErrorState title={t.common.errorTitle} body={t.common.errorBody}
          retryLabel={t.common.retry} onRetry={() => void cities.refetch()} />
      ) : cities.data.length === 0 ? (
        <EmptyState icon="location-outline" title={t.cities.emptyTitle} body={t.cities.emptyBody} />
      ) : (
        <View style={{ gap: theme.spacing.md }}>
          {(cities.data ?? []).map((city) => {
            const selected = city.id === selectedCity?.id;
            return (
              <Card
                key={city.id}
                selected={selected}
                onPress={() => { setSlug(city.slug); setCityId(city.id); }}
                accessibilityLabel={city.name}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.lg,
                  padding: theme.spacing.md,
                }}
              >
                <Tile tone={cityTone(city.slug)} size={56}>
                  <Text variant="title" color="accent">
                    {city.name.charAt(0)}
                  </Text>
                </Tile>
                <View style={{ flex: 1 }}>
                  <Text variant="heading">{city.name}</Text>
                  <Text variant="caption" color="textMuted">
                    {city.routeCount === undefined ? '' : plural(t.cities.routeCount, city.routeCount)}
                  </Text>
                </View>
                {selected ? (
                  <Ionicons name="checkmark-circle" size={26} color={theme.colors.success} />
                ) : null}
              </Card>
            );
          })}
        </View>
      )}
    </WizardLayout>
  );
}
