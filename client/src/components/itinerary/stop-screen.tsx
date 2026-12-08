import { ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '@/components/layout/page';
import { StatStrip, type StatItem } from '@/components/route/stats-card';
import { StreetIllustration } from '@/components/route/street-illustration';
import { SaveIconButton } from '@/components/save-buttons';
import { Button } from '@/components/ui/button';
import { CategorySwatch } from '@/components/ui/category-icon';
import { IconButton } from '@/components/ui/icon-button';
import { EmptyState } from '@/components/ui/state-view';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { formatHours } from '@/lib/format';
import { legWalkMinutes, stopCategory } from '@/lib/itinerary';
import { stopMainKind, stopPrice } from '@/lib/stop-format';
import { useTheme } from '@/theme';
import type { Itinerary } from '@/types/itinerary';

const HERO_HEIGHT = 280;

/** Detail of one stop (spec 4.1.7 — View Point of Interest), per the mockup. */
export function StopScreen({
  itinerary,
  position,
  why,
  routeId,
}: {
  itinerary: Itinerary;
  position: number;
  /** "Why it's on your route" text; the stop's own reason wins when it has one. */
  why?: string;
  /** Ready-made route the stop belongs to, for the save button. */
  routeId?: string;
}) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const stop = itinerary.stops.find((candidate) => candidate.position === position);
  const back = () => router.replace(itinerary.backHref as Href);

  if (!stop) {
    return (
      <Page edgeTop>
        <EmptyState
          icon="help-circle-outline"
          title={t.common.notFoundTitle}
          body={t.common.notFoundBody}
          action={{ label: t.route.backToRoute, onPress: back }}
        />
      </Page>
    );
  }

  const category = stopCategory(stop);
  const kind = stopMainKind(stop, itinerary, i18n);
  const price = stopPrice(stop, i18n);
  const reason = stop.reason ?? why;
  const walk = legWalkMinutes(itinerary).get(stop.id);

  const stats: StatItem[] = [
    stop.visitMinutes !== undefined
      ? { value: formatHours(stop.visitMinutes, i18n), label: t.trasa.atStop }
      : null,
    price ? { value: price, label: t.trasa.perPersonStat } : null,
    walk !== undefined
      ? { value: format(t.units.minutesShort, { value: walk }), label: t.trasa.walkHere }
      : null,
  ].filter((item): item is StatItem => !!item);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
        <View style={{ height: HERO_HEIGHT + insets.top, overflow: 'hidden' }}>
          {stop.imageUrl ? (
            <Image
              source={{ uri: stop.imageUrl }}
              accessibilityLabel={stop.name}
              contentFit="cover"
              style={{
                flex: 1,
                borderBottomWidth: theme.borders.base,
                borderColor: theme.colors.text,
              }}
            />
          ) : (
            <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#DDE1F5' }}>
              <StreetIllustration height={HERO_HEIGHT} />
            </View>
          )}
          <View
            style={{
              position: 'absolute',
              top: insets.top + theme.spacing.lg,
              left: theme.spacing.xl,
              right: theme.spacing.xl,
              flexDirection: 'row',
              justifyContent: 'space-between',
            }}
          >
            <IconButton
              icon="chevron-back"
              accessibilityLabel={t.route.backToRoute}
              onPress={back}
            />
            <SaveIconButton routeId={routeId} />
          </View>
        </View>

        <View
          style={{
            padding: theme.spacing.xl,
            paddingTop: theme.spacing['2xl'],
            gap: theme.spacing.lg,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.lg }}>
            {kind ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.sm,
                  paddingHorizontal: theme.spacing.md,
                  minHeight: 34,
                  borderWidth: theme.borders.thin,
                  borderColor: theme.colors.text,
                }}
              >
                {category ? <CategorySwatch category={category} /> : null}
                <Text variant="bodyStrong">{kind}</Text>
              </View>
            ) : null}
            <Text variant="body" color="textMuted">
              {format(t.trasa.stopOf, { position: stop.position, total: itinerary.stops.length })}
            </Text>
          </View>

          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="display" accessibilityRole="header">
              {stop.name}
            </Text>
            {stop.address ? (
              <Text variant="body" color="textMuted" style={{ fontSize: 16 }}>
                {stop.address}
              </Text>
            ) : null}
          </View>

          {stats.length > 0 ? <StatStrip items={stats} /> : null}

          {stop.description ? (
            <Text variant="body" style={{ fontSize: 16, lineHeight: 24 }}>
              {stop.description}
            </Text>
          ) : null}

          {reason ? (
            <View
              style={{
                padding: theme.spacing.lg,
                gap: theme.spacing.xs,
                backgroundColor: theme.colors.surface,
                borderWidth: theme.borders.base,
                borderColor: theme.colors.border,
              }}
            >
              <Text variant="cardTitle">{t.trasa.whyTitle}</Text>
              <Text variant="body" color="textMuted">
                {reason}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          gap: theme.spacing.md,
          paddingHorizontal: theme.spacing.xl,
          paddingTop: theme.spacing.md,
          paddingBottom: Math.max(insets.bottom, theme.spacing.xl),
        }}
      >
        <Button
          label={t.route.backToRoute}
          variant="secondary"
          onPress={back}
          style={{ flex: 1 }}
        />
        <Button
          label={t.trasa.showOnMap}
          onPress={() =>
            router.push({
              pathname: `${itinerary.backHref}/map` as never,
              params: { stop: String(stop.position) },
            })
          }
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}
