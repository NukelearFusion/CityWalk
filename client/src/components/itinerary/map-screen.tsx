import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RouteMap } from '@/components/route-map';
import { Button } from '@/components/ui/button';
import { CategorySwatch } from '@/components/ui/category-icon';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedProgress } from '@/components/ui/segmented-progress';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { formatHours } from '@/lib/format';
import { isHovered } from '@/lib/interaction';
import { legWalkMinutes, stopCategory, stopColor } from '@/lib/itinerary';
import { walkingDirectionsUrl } from '@/lib/maps-link';
import { stopMainKind, stopPrice } from '@/lib/stop-format';
import { useTheme } from '@/theme';
import type { Itinerary } from '@/types/itinerary';

/** Height the bottom panel covers, so the map keeps markers above it. */
const PANEL_INSET = 330;

/**
 * Walking mode: the route on a full map, the current stop in a panel at the
 * bottom, stepping through stops one by one.
 */
export function MapScreen({
  itinerary,
  initialIndex = 0,
}: {
  itinerary: Itinerary;
  initialIndex?: number;
}) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const { stops } = itinerary;
  const walks = legWalkMinutes(itinerary);
  const [index, setIndex] = useState(Math.min(initialIndex, Math.max(0, stops.length - 1)));
  const [fitKey, setFitKey] = useState(0);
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
  const openStop = () =>
    current && router.push(`${itinerary.backHref}/stop/${current.position}` as Href);

  const category = current ? stopCategory(current) : undefined;
  const kind = current ? stopMainKind(current, itinerary, i18n) : null;
  const price = current ? stopPrice(current, i18n) : undefined;
  const chips = current
    ? [
        kind ? { key: 'kind', label: kind, swatch: category } : null,
        current.visitMinutes !== undefined
          ? { key: 'time', label: formatHours(current.visitMinutes, i18n) }
          : null,
        price ? { key: 'price', label: price } : null,
      ].filter((chip): chip is { key: string; label: string; swatch?: typeof category } => !!chip)
    : [];

  return (
    <View style={{ flex: 1, backgroundColor: theme.mapColors.land }}>
      <RouteMap
        points={stops.map((stop) => ({ ...stop, color: stopColor(stop) }))}
        geometry={itinerary.geometry}
        currentId={current?.id ?? null}
        focusedId={following ? (current?.id ?? null) : null}
        onSelect={(point) => goTo(stops.findIndex((stop) => stop.id === point.id))}
        fitKey={fitKey}
        inset={{ top: insets.top + 64, bottom: PANEL_INSET }}
        style={{ flex: 1 }}
      />

      <View
        style={{
          position: 'absolute',
          top: insets.top + theme.spacing.lg,
          left: theme.spacing.xl,
          right: theme.spacing.xl,
          flexDirection: 'row',
          justifyContent: 'space-between',
          zIndex: 1000,
        }}
      >
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={t.trasa.stopList}
          style={(state) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
            height: 48,
            paddingHorizontal: theme.spacing.lg,
            borderWidth: theme.borders.base,
            borderColor: theme.colors.text,
            backgroundColor:
              isHovered(state) || state.pressed ? theme.colors.background : theme.colors.surface,
          })}
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.text} />
          <Text variant="button">{t.trasa.stopList}</Text>
        </Pressable>
        <IconButton
          icon="locate-outline"
          size={48}
          accessibilityLabel={t.trasa.myLocation}
          onPress={recenter}
        />
      </View>

      {current ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 1000,
            backgroundColor: theme.colors.surface,
            borderTopWidth: theme.borders.base,
            borderTopColor: theme.colors.text,
            paddingHorizontal: theme.spacing.xl,
            paddingTop: theme.spacing.xl,
            paddingBottom: Math.max(insets.bottom, theme.spacing.xl),
            gap: theme.spacing.md,
          }}
        >
          <SegmentedProgress
            total={stops.length}
            done={index}
            currentColor={stopColor(current) ?? theme.colors.text}
          />

          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginTop: theme.spacing.xs,
            }}
          >
            <Text variant="body" color="textMuted">
              {format(t.trasa.stopOf, { position: index + 1, total: stops.length })}
            </Text>
            {walks.has(current.id) ? (
              <Text variant="body" color="textMuted">
                {format(t.trasa.minAway, { minutes: walks.get(current.id)! })}
              </Text>
            ) : null}
          </View>

          <Pressable
            onPress={openStop}
            accessibilityRole="link"
            accessibilityLabel={format(t.trasa.openStop, { name: current.name })}
            style={(state) => ({
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: theme.spacing.md,
              opacity: state.pressed || isHovered(state) ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                flexShrink: 1,
                fontFamily: theme.fonts.bold,
                fontSize: 26,
                lineHeight: 30,
                letterSpacing: -0.65,
              }}
            >
              {current.name}
            </Text>
            <Ionicons name="chevron-forward" size={24} color={theme.colors.text} />
          </Pressable>

          {current.address ? (
            <Text variant="body" color="textMuted" style={{ marginTop: -theme.spacing.sm }}>
              {current.address}
            </Text>
          ) : null}

          {chips.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
              {chips.map((chip) => (
                <View
                  key={chip.key}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                    paddingHorizontal: theme.spacing.md,
                    minHeight: 36,
                    borderWidth: theme.borders.base,
                    borderColor: theme.colors.text,
                  }}
                >
                  {chip.swatch ? <CategorySwatch category={chip.swatch} /> : null}
                  <Text variant="bodyStrong">{chip.label}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ padding: theme.spacing.md, backgroundColor: theme.colors.background }}>
            <Text variant="body" color="textMuted">
              {next ? (
                <>
                  {t.trasa.then} <Text variant="bodyStrong">{next.name}</Text>
                  {walks.has(next.id)
                    ? format(t.trasa.thenWalk, { minutes: walks.get(next.id)! })
                    : ''}
                </>
              ) : (
                t.trasa.lastStop
              )}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
            <Button
              label={t.route.openInMaps}
              variant="secondary"
              onPress={openInMaps}
              style={{ flex: 1 }}
            />
            <Button
              label={isLast ? t.trasa.finish : t.trasa.imHere}
              onPress={isLast ? back : () => goTo(index + 1)}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
