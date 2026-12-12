import { Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Text } from '@/components/ui/text';
import { CityGeometry } from '@/components/city-geometry';
import { CategoryBadges } from '@/components/category-badges';
import { useI18n } from '@/i18n';
import { formatDistance, formatDuration } from '@/lib/format';
import { routeHref } from '@/lib/browse';
import { useTheme } from '@/theme';
import type { CuratedRouteSummary } from '@/types/api';

export interface RouteRowProps {
  route: CuratedRouteSummary;
  /** Prefixes the meta line with the city, for lists that mix cities. */
  showCity?: boolean;
}

/** A ready-made route as a compact row: tile, name, "3.5 h · 3 km". */
export function RouteRow({ route, showCity = false }: RouteRowProps) {
  const theme = useTheme();
  const i18n = useI18n();
  const router = useRouter();
  const { title, statistics, imageUrl } = route;

  const meta = [
    showCity ? route.city.name : null,
    formatDuration(statistics.totalDurationMinutes, i18n),
    formatDistance(statistics.distanceMeters, i18n),
    i18n.plural(i18n.t.units.stops, statistics.stopCount),
    statistics.estimatedCostPln === 0 ? i18n.t.route.free : i18n.format(i18n.t.units.approxCurrency, { value: statistics.estimatedCostPln }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push(routeHref(route.id))}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${route.city.name}`}
      style={({ pressed }) => ({
        opacity: pressed ? 0.7 : 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderBottomWidth: 1, borderBottomColor: theme.colors.border,
      })}
    >
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} accessibilityLabel={title} contentFit="cover"
          style={{ width: 60, height: 60, flexShrink: 0, borderRadius: theme.radius.md }} />
      ) : <CityGeometry style={{ width: 60, height: 60, borderRadius: theme.radius.md }} />}

      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={2}>
          {meta}
        </Text>
        <CategoryBadges categoryIds={route.categoryIds} />
      </View>
    </Pressable>
  );
}
