import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RouteMap } from '@/components/route-map';
import { StatStrip, type StatItem } from '@/components/route/stats-card';
import { StopList } from '@/components/route/stop-list';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { TopBar } from '@/components/ui/top-bar';
import { useI18n } from '@/i18n';
import { stopColor } from '@/lib/itinerary';
import { useTheme } from '@/theme';
import type { Itinerary, ItineraryStop } from '@/types/itinerary';

export interface RouteOverviewProps {
  itinerary: Itinerary;
  /** Caption in the top bar ("Poznań, made for you"). */
  caption: string;
  /** Four figures: total time, distance, stops, price per person. */
  stats: StatItem[];
  /** Short text under the title, e.g. a ready-made route's summary. */
  summary?: string;
  description?: string;
  onStopPress?: (stop: ItineraryStop) => void;
  /** Top-right square, e.g. save. */
  topAction?: ReactNode;
  /** Square button left of "Start walking" (another route). */
  secondary?: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean };
  /** Extra content under the itinerary, e.g. an error from regenerating. */
  accessory?: ReactNode;
}

type View_ = 'list' | 'map';

/** The Route screen, shared by ready-made and planned routes. */
export function RouteOverview({
  itinerary,
  caption,
  stats,
  summary,
  description,
  onStopPress,
  topAction,
  secondary,
  accessory,
}: RouteOverviewProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<View_>('list');

  const { stops } = itinerary;
  const base = itinerary.backHref;
  const openMap = () => router.push(`${base}/map` as Href);
  const openStop = (stop: ItineraryStop) =>
    onStopPress ? onStopPress(stop) : router.push(`${base}/stop/${stop.position}` as Href);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + theme.spacing.lg,
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing['2xl'],
          gap: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <TopBar
          left={<IconButton icon="chevron-back" accessibilityLabel={t.trasa.back} onPress={back} />}
          title={caption}
          right={topAction ?? <View style={{ width: 44 }} />}
        />

        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="title" accessibilityRole="header">
            {itinerary.title}
          </Text>
          {summary ? (
            <Text variant="body" color="textMuted">
              {summary}
            </Text>
          ) : null}
        </View>

        <StatStrip items={stats} />

        <SegmentedControl<View_>
          accessibilityLabel={t.trasa.view}
          options={[
            { value: 'list', label: t.trasa.list },
            { value: 'map', label: t.trasa.map },
          ]}
          value={view}
          onChange={setView}
        />

        {stops.length === 0 ? (
          <Text variant="body" color="textMuted">
            {t.route.emptyStops}
          </Text>
        ) : view === 'list' ? (
          <StopList itinerary={itinerary} onStopPress={openStop} />
        ) : (
          <View style={{ borderWidth: theme.borders.base, borderColor: theme.colors.text }}>
            <RouteMap
              points={stops.map((stop) => ({ ...stop, color: stopColor(stop) }))}
              geometry={itinerary.geometry}
              onSelect={(point) => {
                const stop = stops.find((candidate) => candidate.id === point.id);
                if (stop) openStop(stop);
              }}
              style={{ height: 420 }}
            />
          </View>
        )}

        {description ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Text variant="heading">{t.route.descriptionTitle}</Text>
            <Text variant="body" color="textMuted">
              {description}
            </Text>
          </View>
        ) : null}

        {accessory}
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
        {secondary ? (
          <IconButton
            icon={secondary.icon}
            accessibilityLabel={secondary.label}
            onPress={secondary.onPress}
            disabled={secondary.disabled}
            size={52}
            style={{ width: 64 }}
          />
        ) : null}
        <Button
          label={t.trasa.startWalking}
          onPress={openMap}
          disabled={stops.length === 0}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}
