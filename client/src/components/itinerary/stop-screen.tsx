import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { CityGeometry } from '@/components/city-geometry';
import { Page } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { EmptyState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { formatDuration } from '@/lib/format';
import { placeHref } from '@/lib/browse';
import { stopKind, stopPrice } from '@/lib/stop-format';
import { useTheme } from '@/theme';
import type { Itinerary, ItineraryStop } from '@/types/itinerary';

/** Shared presentation for embedded itinerary stops and independent Place resources. */
export function PlaceDetails({ stop, eyebrow, back, backLabel, showPlaceLink = false }: {
  stop: ItineraryStop;
  eyebrow?: string;
  back: () => void;
  backLabel: string;
  showPlaceLink?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const i18n = useI18n();
  const { t } = i18n;
  const { isDesktop, isWide, gutter } = useLayout();
  const router = useRouter();
  const metadata = [
    { label: t.place.address, value: stop.address },
    { label: t.place.visit, value: stop.visitMinutes === undefined ? undefined : formatDuration(stop.visitMinutes, i18n) },
    { label: t.place.cost, value: stopPrice(stop, i18n) },
  ].filter((item) => item.value !== undefined && item.value !== '');

  const hero = (
    <View style={{ height: isDesktop ? 440 : 290 + (isWide ? 0 : insets.top), overflow: 'hidden', backgroundColor: theme.colors.surfaceMuted }}>
      {stop.imageUrl ? <Image source={{ uri: stop.imageUrl }} accessibilityLabel={stop.name} contentFit="cover" style={{ flex: 1 }} />
        : <CityGeometry style={{ flex: 1 }} />}
      <IconButton icon="chevron-back" accessibilityLabel={backLabel} onPress={back}
        style={{ position: 'absolute', top: (isWide ? 0 : insets.top) + theme.spacing['2xl'], left: gutter }} />
    </View>
  );
  const body = (
    <View style={{ gap: theme.spacing.lg }}>
      {eyebrow ? <Text variant="eyebrow" style={{ color: stop.categoryIds?.[0] ? theme.categoryPalette[stop.categoryIds[0]].ink : theme.colors.accent }}>{eyebrow}</Text> : null}
      <Text variant={isDesktop ? 'displayXL' : 'display'} accessibilityRole="header">{stop.name}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: theme.colors.text,
        borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
        {metadata.map(({ label, value }, index) => (
          <View key={label} style={{ flex: index === 0 ? 1.5 : 1, minWidth: 80, gap: theme.spacing.xs,
            paddingVertical: theme.spacing.md, paddingHorizontal: index === 0 ? 0 : theme.spacing.md,
            borderLeftWidth: index === 0 ? 0 : 1, borderLeftColor: theme.colors.border }}>
            <Text variant="label" color="textMuted">{label}</Text>
            <Text variant="caption" style={{ fontFamily: theme.fonts.semibold }}>{value}</Text>
          </View>
        ))}
      </View>
      {stop.description ? <Text variant="body" style={{ fontSize: 14.5, lineHeight: 23 }}>{stop.description}</Text> : null}
      {showPlaceLink ? <Button label={t.place.details} onPress={() => router.push(placeHref(stop.id))} variant="outline" /> : null}
    </View>
  );
  const action = <Button label={backLabel} size="lg" onPress={back} />;

  return (
    <Page fullBleed={!isWide} edgeTop
      footer={isDesktop ? undefined : <View style={{ padding: theme.spacing['2xl'], paddingBottom: Math.max(insets.bottom, theme.spacing['2xl']) }}>{action}</View>}>
      {isDesktop ? (
        <View style={{ flexDirection: 'row', gap: theme.spacing['4xl'] }}>
          <View style={{ width: '42%' }}>{hero}</View>
          <View style={{ flex: 1, gap: theme.spacing['3xl'] }}>{body}{action}</View>
        </View>
      ) : <>{hero}<View style={{ padding: isWide ? 0 : gutter, paddingTop: theme.spacing.xl }}>{body}</View></>}
    </Page>
  );
}

export function StopScreen({ itinerary, position }: { itinerary: Itinerary; position: number }) {
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();
  const stop = itinerary.stops.find((candidate) => candidate.position === position);
  const back = () => router.replace(itinerary.backHref as Href);
  if (!stop) return <Page edgeTop><EmptyState icon="help-circle-outline" title={t.common.notFoundTitle}
    body={t.common.notFoundBody} action={{ label: t.route.backToRoute, onPress: back }} /></Page>;
  const kind = stopKind(stop, i18n);
  return <PlaceDetails stop={stop} back={back} backLabel={t.route.backToRoute} showPlaceLink
    eyebrow={[format(t.route.stopCounter, { position, total: itinerary.stops.length }), kind].filter(Boolean).join(' · ')} />;
}
