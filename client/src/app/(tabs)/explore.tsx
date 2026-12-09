import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { CityCard } from '@/components/city-card';
import { CityPicker } from '@/components/city-picker';
import { FilterGroup, type FilterOption } from '@/components/filter-group';
import { Grid } from '@/components/layout/grid';
import { Page } from '@/components/layout/page';
import { RouteRow } from '@/components/route-row';
import { SearchField } from '@/components/search-field';
import { SectionHeader } from '@/components/ui/section-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { useCategories, useCities, useCuratedRoutes } from '@/api/queries';
import { useSelectedCity } from '@/context/city';
import { INTEREST_CATEGORY_IDS } from '@/lib/generator';
import { filterCuratedRoutes } from '@/lib/browse';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import type { CategoryId } from '@/types/api';

/** `undefined` means "no upper bound" for the numeric filters. */
type Bound = number | undefined;

const DURATION_BOUNDS: Bound[] = [undefined, 45, 90, 150];
const DISTANCE_BOUNDS: Bound[] = [undefined, 2, 5, 10];

/**
 * Cities and ready-made routes with search and filters
 * (spec 4.1.11 – 4.1.14, 4.1.18).
 */
export default function ExploreScreen() {
  const theme = useTheme();
  const { t, format, plural } = useI18n();
  const { isWide, isDesktop, gutter } = useLayout();

  const [term, setTerm] = useState('');
  const [category, setCategory] = useState<CategoryId | undefined>(undefined);
  const [maxDuration, setMaxDuration] = useState<Bound>(undefined);
  const [maxDistance, setMaxDistance] = useState<Bound>(undefined);

  const debouncedTerm = useDebouncedValue(term);

  const cities = useCities();
  const { city } = useSelectedCity();
  const categories = useCategories();
  const routes = useCuratedRoutes({ cityId: city?.id }, !!city);

  const categoryOptions = useMemo<FilterOption<CategoryId | undefined>[]>(
    () => [
      { value: undefined, label: t.search.anyCategory },
      ...(categories.data ?? []).filter(({ id }) => INTEREST_CATEGORY_IDS.some((supported) => supported === id)).map(({ id }) => ({ value: id, label: t.apiCategories[id] })),
    ],
    [t, categories.data],
  );

  const boundOptions = (bounds: Bound[], anyLabel: string, unit: string) =>
    bounds.map((value) => ({
      value,
      label:
        value === undefined ? anyLabel : format(t.search.upTo, { value: format(unit, { value }) }),
    }));

  const bleed = isWide ? 0 : gutter;
  const results = filterCuratedRoutes(routes.data ?? [], {
    term: debouncedTerm, categoryId: category,
    maxMinutes: maxDuration, maxDistanceMeters: maxDistance === undefined ? undefined : maxDistance * 1000,
  });

  return (
    <Page edgeTop>
      <View style={{ gap: theme.spacing['2xl'] }}>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant={isDesktop ? 'displayXL' : 'display'}>{t.explore.title}</Text>
          <Text variant="body" color="textMuted">
            {t.explore.subtitle}
          </Text>
        </View>

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={t.explore.citiesTitle} />
          {cities.isPending ? (
            <LoadingState />
          ) : cities.error ? (
            <ErrorState
              title={t.common.errorTitle}
              body={t.common.errorBody}
              retryLabel={t.common.retry}
              onRetry={() => void cities.refetch()}
            />
          ) : cities.data.length === 0 ? (
            <EmptyState icon="location-outline" title={t.cities.emptyTitle} body={t.cities.emptyBody} />
          ) : (
            <Grid columns={isDesktop ? 4 : isWide ? 2 : 1} gap={theme.spacing.md}>
              {(cities.data ?? []).map((city) => (
                <CityCard key={city.id} city={city} />
              ))}
            </Grid>
          )}
        </View>

        <View style={{ gap: theme.spacing.lg }}>
          <SectionHeader title={t.explore.routesTitle} />
          <CityPicker />
          <View style={{ maxWidth: isWide ? 560 : undefined }}>
            <SearchField
              value={term}
              onChangeText={setTerm}
              placeholder={t.search.placeholder}
              clearLabel={t.search.clear}
            />
          </View>

          {categories.error ? (
            <ErrorState title={t.common.errorTitle} body={t.common.errorBody}
              retryLabel={t.common.retry} onRetry={() => void categories.refetch()} />
          ) : categories.isPending ? <LoadingState /> : <FilterGroup
            title={t.search.category}
            bleed={bleed}
            options={categoryOptions}
            value={category}
            onChange={setCategory}
          />}
          <FilterGroup
            title={t.search.duration}
            bleed={bleed}
            options={boundOptions(DURATION_BOUNDS, t.search.anyDuration, t.units.minutesShort)}
            value={maxDuration}
            onChange={setMaxDuration}
          />
          <FilterGroup
            title={t.search.distance}
            bleed={bleed}
            options={boundOptions(DISTANCE_BOUNDS, t.search.anyDistance, t.units.kilometersShort)}
            value={maxDistance}
            onChange={setMaxDistance}
          />

          {cities.isPending || (!!city && routes.isPending) ? (
            <LoadingState />
          ) : cities.error || routes.error ? (
            <ErrorState
              title={t.common.errorTitle}
              body={t.common.errorBody}
              retryLabel={t.common.retry}
              onRetry={() => { void cities.refetch(); if (city) void routes.refetch(); }}
            />
          ) : results.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title={t.search.emptyTitle}
              body={t.search.emptyBody}
            />
          ) : (
            <View style={{ gap: theme.spacing.md }}>
              <Text variant="caption" color="textMuted">
                {plural(t.search.resultCount, results.length)}
              </Text>
              <Grid columns={isDesktop ? 2 : 1} gap={theme.spacing.md}>
                {results.map((route) => (
                  <RouteRow key={route.id} route={route} showCity />
                ))}
              </Grid>
            </View>
          )}
        </View>
      </View>
    </Page>
  );
}
