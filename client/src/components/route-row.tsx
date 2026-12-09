import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { Tile } from '@/components/ui/tile';
import { CategoryBadges } from '@/components/category-badges';
import { useI18n } from '@/i18n';
import { formatDistance, formatDuration } from '@/lib/format';
import { routeHref } from '@/lib/browse';
import { categoryTone, routeTone } from '@/lib/tone';
import { useTheme } from '@/theme';
import type { RouteSummary } from '@/types/domain';
import type { CuratedRouteSummary } from '@/types/api';

export interface RouteRowProps {
  // Saved still supplies its old presentation shape; browsing uses API types.
  route: CuratedRouteSummary | RouteSummary;
  /** Shows the "Example" badge used for ready-made routes on Home. */
  showExampleBadge?: boolean;
  /** Prefixes the meta line with the city, for lists that mix cities. */
  showCity?: boolean;
}

/** A ready-made route as a compact row: tile, name, "3.5 h · 3 km". */
export function RouteRow({ route, showExampleBadge = false, showCity = false }: RouteRowProps) {
  const theme = useTheme();
  const i18n = useI18n();
  const router = useRouter();
  const current = 'statistics' in route;
  const title = current ? route.title : route.name;
  const statistics = current ? route.statistics : {
    totalDurationMinutes: route.stats.durationMinutes,
    distanceMeters: route.stats.distanceMeters, stopCount: route.stats.stopCount,
  };
  const imageUrl = current ? route.imageUrl : route.coverImageUrl;

  const meta = [
    showCity ? route.city.name : null,
    formatDuration(statistics.totalDurationMinutes, i18n),
    formatDistance(statistics.distanceMeters, i18n),
    i18n.plural(i18n.t.units.stops, statistics.stopCount),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push(routeHref(route.id))}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${route.city.name}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderBottomWidth: 1, borderBottomColor: theme.colors.border,
      }}
    >
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} accessibilityLabel={title} contentFit="cover"
          style={{ width: 56, height: 56, borderRadius: theme.radius.md }} />
      ) : <Tile tone={current ? categoryTone(route.categoryIds[0]) : routeTone(route.category)} size={56}><Ionicons name="business-outline" size={28} color={theme.colors.accent} /></Tile>}

      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {meta}
        </Text>
        {current ? <CategoryBadges categoryIds={route.categoryIds} /> : null}
      </View>

      {showExampleBadge ? <Badge label={i18n.t.home.example} /> : null}
    </Pressable>
  );
}
