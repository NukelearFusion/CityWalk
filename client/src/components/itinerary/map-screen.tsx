import { useState } from 'react';
import { Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CategoryBadges } from '@/components/category-badges';
import { RouteMap } from '@/components/route-map';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { formatHours } from '@/lib/format';
import { isHovered } from '@/lib/interaction';
import { walkingDirectionsUrl } from '@/lib/maps-link';
import { placeHref } from '@/lib/browse';
import { stopPrice } from '@/lib/stop-format';
import { layout, useTheme } from '@/theme';
import type { Itinerary } from '@/types/itinerary';

const SIDE_PANEL = 400;
/** Height the phone bottom sheet covers, so the map keeps markers above it. */
const SHEET_INSET = 290;

/**
 * Walking mode: the route on a full map with the current stop in a sheet
 * (phone) or a side panel (desktop), stepping through stops one by one.
 */
export function MapScreen({
  itinerary,
  initialIndex = 0,
  onBackHome,
}: {
  itinerary: Itinerary;
  initialIndex?: number;
  onBackHome?: () => void;
}) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();
  const { isWide, isDesktop } = useLayout();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [legendHeight, setLegendHeight] = useState(32);

  const { stops } = itinerary;
  const [index, setIndex] = useState(Math.min(initialIndex, Math.max(0, stops.length - 1)));
  const [fitKey, setFitKey] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(SHEET_INSET);
  const [following, setFollowing] = useState(initialIndex > 0);

  const current = stops[index];
  const next = stops[index + 1];
  const isLast = index >= stops.length - 1;

  const goTo = (target: number) => {
    setIndex(target);
    setFollowing(true);
  };

  const recenter = () => {
    setFollowing(false);
    setFitKey((key) => key + 1);
  };

  const openInMaps = () => {
    if (!current) return;
    // From the current stop to the end of the route.
    const url = walkingDirectionsUrl(stops.slice(index));
    const single = `https://www.google.com/maps/search/?api=1&query=${current.latitude},${current.longitude}`;
    void Linking.openURL(url && stops.length - index > 1 ? url : single);
  };

  const back = () => router.replace(itinerary.backHref as Href);

  const map = (
    <RouteMap
      points={stops}
      geometry={itinerary.geometry}
      focusedId={following ? (current?.id ?? null) : null}
      onSelect={(point) => goTo(stops.findIndex((stop) => stop.id === point.id))}
      fitKey={fitKey}
      inset={isDesktop ? undefined : { top: insets.top + 56 + (itinerary.categoryIds?.length ? legendHeight + theme.spacing.lg : 0), bottom: sheetHeight }}
      style={{ flex: 1 }}
    />
  );

  const meta = current
    ? [
        current.address,
        current.visitMinutes ? formatHours(current.visitMinutes, i18n) : null,
        stopPrice(current, i18n),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const panel = current ? (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.md }}
      style={{ maxHeight: Math.min(400, height * 0.55) }}>
      {/* One segment per stop; the ones walked so far are filled. */}
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        {stops.map((stop, position) => (
          <View
            key={stop.id}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              backgroundColor: position < index ? theme.colors.success : position === index ? theme.colors.accent : theme.colors.border,
            }}
          />
        ))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: theme.spacing.sm }}>
        <Text variant="eyebrow" color="eyebrow">{format(t.route.stopCounter, { position: index + 1, total: stops.length })}</Text>
        {current.categoryIds?.length ? <CategoryBadges categoryIds={current.categoryIds} /> : null}
      </View>

      <Pressable
        onPress={() => router.push(placeHref(current.id))}
        accessibilityRole="link"
        accessibilityLabel={`${t.route.details}: ${current.name}`}
        style={(state) => ({ opacity: state.pressed || isHovered(state) ? 0.7 : 1, gap: 2 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <Text variant="categoryTitle" style={{ flexShrink: 1 }}>
            {current.name}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
        </View>
        {meta ? (
          <Text variant="caption" color="textMuted">
            {meta}
          </Text>
        ) : null}
      </Pressable>

      <View
        style={{
          paddingTop: theme.spacing.md,
          borderTopWidth: 1, borderTopColor: theme.colors.border,
        }}
      >
        <Text variant="caption" color="textMuted">
          {next ? (
            <>
              {t.route.next}{' '}
              <Text variant="caption" style={{ fontFamily: theme.fonts.semibold }}>
                {next.name}
              </Text>
            </>
          ) : (
            t.route.lastStop
          )}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
        <Button label={t.route.openInMaps} variant="outline" onPress={openInMaps} style={{ flex: 1, paddingHorizontal: theme.spacing.sm }} />
        <Button
          label={isLast ? t.route.finish : t.route.nextStop}
          onPress={isLast ? back : () => goTo(index + 1)}
          style={{ flex: 1, paddingHorizontal: theme.spacing.sm }}
        />
      </View>
    </ScrollView>
  ) : null;

  const itineraryPill = (
    <Pressable
      onPress={back}
      accessibilityRole="button"
      accessibilityLabel={t.route.backToRoute}
      style={(state) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        height: 48,
        paddingHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.full,
        backgroundColor: isHovered(state) ? theme.colors.surfaceMuted : theme.colors.surface,
        ...theme.elevation.floating,
      })}
    >
      {isWide && !onBackHome ? <Ionicons name="chevron-back" size={16} color={theme.colors.text} /> : null}
      <Text variant="bodyStrong">{t.route.itinerary}</Text>
    </Pressable>
  );

  const recenterButton = (
    <IconButton icon="locate-outline" accessibilityLabel={t.route.recenter} onPress={recenter} style={{ width: 48, height: 48, ...theme.elevation.floating }} />
  );
  const backControls = <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
    {onBackHome ? <IconButton icon="chevron-back" accessibilityLabel={t.common.goHome} onPress={onBackHome}
      style={{ width: 48, height: 48, ...theme.elevation.floating }} /> : null}
    {itineraryPill}
  </View>;

  if (isDesktop) {
    return (
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          paddingTop: layout.headerHeight,
          backgroundColor: theme.colors.background,
        }}
      >
        <View style={{ flex: 1 }}>
          {map}
          <View
            style={{
              position: 'absolute',
              top: theme.spacing.lg,
              left: theme.spacing.lg,
              right: theme.spacing.lg,
              flexDirection: 'row',
              justifyContent: 'space-between',
              zIndex: 1000,
            }}
          >
            {backControls}
            {recenterButton}
          </View>
        </View>
        <View
          style={{
            width: SIDE_PANEL,
            padding: theme.spacing['2xl'],
            gap: theme.spacing.xl,
            backgroundColor: theme.colors.background,
            borderLeftWidth: 1,
            borderLeftColor: theme.colors.border,
          }}
        >
          <View style={{ gap: 2 }}>
            <Text variant="caption" color="textMuted">
              {itinerary.cityName}
            </Text>
            <Text variant="heading">{itinerary.title}</Text>
          </View>
          {panel}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      {map}

      <View
        style={{
          position: 'absolute',
          top: (isWide ? layout.headerHeight : insets.top) + theme.spacing.md,
          left: theme.spacing.lg,
          right: theme.spacing.lg,
          flexDirection: 'row',
          justifyContent: 'space-between',
          zIndex: 1000,
        }}
      >
        {backControls}
        {recenterButton}
      </View>

      {itinerary.categoryIds?.length ? <View onLayout={(event) => setLegendHeight(event.nativeEvent.layout.height)}
        style={{ position: 'absolute', top: (isWide ? layout.headerHeight : insets.top) + 72,
          left: theme.spacing.xl, right: theme.spacing.xl, alignItems: 'flex-start', zIndex: 1000 }}>
        <View style={{ backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, padding: theme.spacing.sm, ...theme.elevation.floating }}>
          <CategoryBadges categoryIds={itinerary.categoryIds} dots />
        </View>
      </View> : null}

      <View onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 1000,
          backgroundColor: theme.colors.background,
          borderTopLeftRadius: theme.radius.xl,
          borderTopRightRadius: theme.radius.xl,
          paddingHorizontal: theme.spacing['2xl'],
          paddingTop: theme.spacing.md,
          paddingBottom: Math.max(insets.bottom, theme.spacing.lg),
          gap: theme.spacing.md,
          ...theme.elevation.raised,
        }}
      >
        {panel}
      </View>
    </View>
  );
}
