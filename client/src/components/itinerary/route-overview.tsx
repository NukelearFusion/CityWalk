import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { CategoryBadges } from '@/components/category-badges';
import { Page } from '@/components/layout/page';
import { RouteMap } from '@/components/route-map';
import { StatsCard, type StatItem } from '@/components/route/stats-card';
import { StopRow } from '@/components/route/stop-row';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { formatDuration } from '@/lib/format';
import { stopPrice } from '@/lib/stop-format';
import { webStyle } from '@/lib/web-style';
import { layout, useTheme } from '@/theme';
import type { Itinerary, ItineraryStop } from '@/types/itinerary';

export interface RouteOverviewProps {
  leadingAction?: ReactNode;
  itinerary: Itinerary;
  /** Kicker above the title ("YOUR ROUTE · POZNAŃ"). */
  eyebrow: string;
  summary?: string;
  description?: string;
  imageUrl?: string | null;
  onStopPress?: (stop: ItineraryStop) => void;
  stats: StatItem[];
  /** Overflow menu next to the route heading. */
  headerActions?: ReactNode;
  /** Route controls below the itinerary, e.g. exclusions and preference editing. */
  accessory?: ReactNode;
}

const PREVIEW_HEIGHT = 216;
const SIDE_COLUMN = 480;

/** The Route screen from the mockup, shared by ready-made and planned routes. */
export function RouteOverview({
  itinerary,
  eyebrow,
  summary,
  description,
  imageUrl,
  onStopPress,
  stats,
  headerActions,
  leadingAction,
  accessory,
}: RouteOverviewProps) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t } = i18n;
  const router = useRouter();
  const { isDesktop, isWide, gutter } = useLayout();
  const insets = useSafeAreaInsets();

  const { stops } = itinerary;
  const base = itinerary.backHref;
  const openMap = () => router.push(`${base}/map` as Href);
  const openStop = (position: number) => router.push(`${base}/stop/${position}` as Href);

  const header = (
    <View style={{ gap: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.md }}>
        {leadingAction}
        <Text variant="eyebrow" color="eyebrow" style={{ flex: 1 }}>{eyebrow}</Text>
        {headerActions}
      </View>
      <Text variant={isDesktop ? 'displayXL' : 'title'}>{itinerary.title}</Text>
      {itinerary.categoryIds ? <CategoryBadges categoryIds={itinerary.categoryIds} /> : null}
      {imageUrl ? <Image source={{ uri: imageUrl }} accessibilityLabel={itinerary.title}
        contentFit="cover" style={{ height: PREVIEW_HEIGHT, borderRadius: theme.radius.lg }} /> : null}
      {summary ? (
        <Text variant="body" color="textMuted">
          {summary}
        </Text>
      ) : null}
    </View>
  );

  const map =
    stops.length > 0 ? (
      <Pressable
        onPress={openMap}
        accessibilityRole="button"
        accessibilityLabel={t.route.mapTitle}
        style={{ borderRadius: isWide ? theme.radius.lg : 0, overflow: 'hidden' }}
      >
        <RouteMap
          points={stops}
          geometry={itinerary.geometry}
          interactive={false}
          style={{ height: isDesktop ? 480 : PREVIEW_HEIGHT }}
        />
      </Pressable>
    ) : null;

  const itineraryList = (
    <View style={{ gap: theme.spacing.md }}>
      <Text variant="heading">{t.route.stopsTitle}</Text>
      {stops.length === 0 ? (
        <Text variant="body" color="textMuted">
          {t.route.emptyStops}
        </Text>
      ) : (
        <View>
          {stops.map((stop, index) => (
            <StopRow
              key={stop.id}
              position={stop.position}
              name={stop.name}
              categoryIds={stop.categoryIds}
              meta={stop.visitMinutes !== undefined ? formatDuration(stop.visitMinutes, i18n) : stop.description}
              price={stopPrice(stop, i18n)}
              last={index === stops.length - 1}
              onPress={() => onStopPress ? onStopPress(stop) : openStop(stop.position)}
            />
          ))}
        </View>
      )}
    </View>
  );

  const about = description ? (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="heading">{t.route.descriptionTitle}</Text>
      <Text variant="body" color="textMuted">
        {description}
      </Text>
    </View>
  ) : null;

  const actions = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
      <Button
        label={t.route.startRoute}
        size="lg"
        onPress={openMap}
        disabled={stops.length === 0}
        style={{ flex: 1 }}
      />
    </View>
  );

  if (isDesktop) {
    return (
      <Page>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing['4xl'] }}>
          <View style={{ flex: 1, gap: theme.spacing['2xl'] }}>
            {header}
            <StatsCard items={stats} />
            {itineraryList}
            {accessory}
            {about}
          </View>
          <View
            style={[
              { width: SIDE_COLUMN, gap: theme.spacing.lg },
              webStyle({ position: 'sticky', top: layout.headerHeight + theme.spacing['2xl'] }),
            ]}
          >
            {map}
            {actions}
          </View>
        </View>
      </Page>
    );
  }

  return (
    <Page fullBleed={!isWide}
      footer={
        <View
          style={{
            paddingHorizontal: gutter,
            paddingTop: theme.spacing.md,
            paddingBottom: Math.max(insets.bottom, theme.spacing.md),
            backgroundColor: theme.colors.background,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
          }}
        >
          {actions}
        </View>
      }
    >
      <View style={{ gap: theme.spacing.lg }}>
        {map}
        <View style={{ paddingHorizontal: isWide ? 0 : gutter, gap: theme.spacing.lg }}>
          {header}
          <StatsCard items={stats} />
          {itineraryList}
          {accessory}
          {about}
        </View>
      </View>
    </Page>
  );
}
