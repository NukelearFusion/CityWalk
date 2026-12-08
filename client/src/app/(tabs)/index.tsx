import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CityPicker } from '@/components/city-picker';
import { AiEntry } from '@/components/home/ai-entry';
import { RouteProgress, type RouteStation } from '@/components/home/route-progress';
import { ThemeTiles } from '@/components/home/theme-tiles';
import { Logo } from '@/components/layout/logo';
import { Page } from '@/components/layout/page';
import { RouteTicket } from '@/components/route-ticket';
import { ErrorState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { useCities, useCuratedRoutes } from '@/api/queries';
import { useSelectedCity } from '@/context/city';
import { usePlan } from '@/context/plan';
import { useI18n } from '@/i18n';
import { routeHref } from '@/lib/browse';
import { formatHours } from '@/lib/format';
import { generationErrorMessage, PLANNED_ROUTE_HREF } from '@/lib/plan-copy';
import { useStepsSeen } from '@/lib/steps-seen';
import { useTheme } from '@/theme';
import type { CategoryId } from '@/types/api';

/** Ready-made examples shown on Home; the rest live in Explore. */
const READY_LIMIT = 2;

/** Home: the planner's progress up front, themes and ready-made routes below (spec 4.1.1). */
export default function HomeScreen() {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();
  const { city } = useSelectedCity();
  const cities = useCities();
  const featured = useCuratedRoutes({ cityId: city?.id }, !!city);
  const seen = useStepsSeen();
  const { preferences, setCategoryIds, generate, generating, failure, ready } = usePlan();

  const interests = preferences.categoryIds;
  const intoValue =
    interests.length === 0
      ? t.trasa.notSet
      : interests
          .map((id, index) => {
            const label = t.interests[id].theme;
            return index === 0 ? label : label.toLocaleLowerCase();
          })
          .join(', ');

  const stations: RouteStation[] = [
    {
      label: t.trasa.stepCity,
      value: city?.name ?? t.trasa.notSet,
      done: !!city,
      onPress: () => router.push('/plan/city'),
    },
    {
      label: t.trasa.stepInto,
      value: intoValue,
      done: interests.length > 0,
      onPress: () => router.push('/plan/interests'),
    },
    {
      label: t.trasa.stepBudget,
      value: seen.includes('budget')
        ? format(t.units.currency, { value: preferences.budgetPln })
        : t.trasa.notSet,
      done: seen.includes('budget'),
      onPress: () => router.push('/plan/budget'),
    },
    {
      label: t.trasa.stepTime,
      value: seen.includes('time') ? formatHours(preferences.maxMinutes, i18n) : t.trasa.any,
      done: seen.includes('time'),
      onPress: () => router.push('/plan/time'),
    },
  ];

  // Time is optional: the walk can be built once city, interests and budget are set.
  const required = stations.slice(0, 3);
  const nextIndex = required.findIndex((station) => !station.done);
  const current = nextIndex === -1 ? undefined : nextIndex;
  const stepKeys = ['city', 'into', 'budget', 'time'] as const;

  const onContinue = async () => {
    if (current !== undefined) {
      stations[current]!.onPress();
      return;
    }
    if (await generate()) router.push(PLANNED_ROUTE_HREF);
  };

  const startWithTheme = (category: CategoryId) => {
    setCategoryIds([category]);
    router.push('/plan/interests');
  };

  const routes = (featured.data ?? []).slice(0, READY_LIMIT);

  return (
    <Page edgeTop>
      <View style={{ gap: theme.spacing['3xl'] }}>
        <View style={{ gap: theme.spacing.xl }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Logo />
            <CityPicker />
          </View>

          <View style={{ gap: theme.spacing.ms, marginTop: theme.spacing.sm }}>
            <Text variant="displayXL" accessibilityRole="header">
              {t.trasa.homeTitle}
            </Text>
            <Text variant="body" color="textMuted" style={{ fontSize: 16, lineHeight: 23 }}>
              {t.trasa.homeSubtitle}
            </Text>
          </View>

          <AiEntry />
        </View>

        <RouteProgress
          stations={stations}
          current={current}
          error={generationErrorMessage(failure, i18n)}
          action={{
            label:
              current === undefined
                ? t.trasa.buildRoute
                : format(t.trasa.continueWith, { step: t.trasa.continueSteps[stepKeys[current]!] }),
            onPress: () => void onContinue(),
            busy: generating,
            disabled: !ready,
          }}
        />

        <View style={{ gap: theme.spacing.lg }}>
          <Text variant="heading" accessibilityRole="header">
            {t.trasa.themesTitle}
          </Text>
          <ThemeTiles onSelect={startWithTheme} />
        </View>

        <View style={{ gap: theme.spacing.lg }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}
          >
            <Text variant="heading" accessibilityRole="header">
              {t.trasa.readyTitle}
            </Text>
            <Pressable
              onPress={() => router.push('/explore')}
              accessibilityRole="link"
              hitSlop={12}
            >
              <Text
                variant="bodyStrong"
                style={{ textDecorationLine: 'underline', fontFamily: theme.fonts.medium }}
              >
                {t.common.seeAll}
              </Text>
            </Pressable>
          </View>

          {cities.isPending || (!!city && featured.isPending) ? (
            <LoadingState />
          ) : cities.error || featured.error ? (
            <ErrorState
              title={t.common.errorTitle}
              body={t.common.errorBody}
              retryLabel={t.common.retry}
              onRetry={() => {
                void cities.refetch();
                if (city) void featured.refetch();
              }}
            />
          ) : routes.length === 0 ? (
            <Text variant="body" color="textMuted">
              {t.home.emptyBody}
            </Text>
          ) : (
            routes.map((route) => (
              <RouteTicket
                key={route.id}
                title={route.title}
                stopCategories={Array.from(
                  { length: route.statistics.stopCount },
                  (_, index) => route.categoryIds[index % Math.max(1, route.categoryIds.length)],
                )}
                durationMinutes={route.statistics.totalDurationMinutes}
                distanceMeters={route.statistics.distanceMeters}
                costPln={route.statistics.estimatedCostPln}
                onPress={() => router.push(routeHref(route.id))}
              />
            ))
          )}
        </View>
      </View>
    </Page>
  );
}
