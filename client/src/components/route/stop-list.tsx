import { Fragment } from 'react';
import { Pressable, View } from 'react-native';
import { CategorySwatch } from '@/components/ui/category-icon';
import { PriceTag } from '@/components/ui/price-tag';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { formatHours } from '@/lib/format';
import { legWalkMinutes, stopCategory, stopColor } from '@/lib/itinerary';
import { isHovered } from '@/lib/interaction';
import { stopMainKind, stopPrice } from '@/lib/stop-format';
import { useTheme } from '@/theme';
import type { Itinerary, ItineraryStop } from '@/types/itinerary';
import { StopMarker } from './stop-marker';

const MARKER = 36;
const RAIL = 4;

/**
 * The itinerary as a line: a 4px ink rail runs through numbered markers, each
 * stop shows its kind, visit length and price, and the walk to the next stop
 * sits between them.
 */
export function StopList({
  itinerary,
  onStopPress,
}: {
  itinerary: Itinerary;
  onStopPress: (stop: ItineraryStop) => void;
}) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;
  const { stops } = itinerary;
  const walks = legWalkMinutes(itinerary);

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderWidth: theme.borders.base,
        borderColor: theme.colors.text,
        paddingVertical: theme.spacing.lg,
        paddingHorizontal: theme.spacing.lg,
      }}
    >
      {stops.map((stop, index) => {
        const next = stops[index + 1];
        const category = stopCategory(stop);
        const kind = stopMainKind(stop, itinerary, i18n);
        const price = stopPrice(stop, i18n);

        return (
          <Fragment key={stop.id}>
            <Pressable
              onPress={() => onStopPress(stop)}
              accessibilityRole="button"
              accessibilityLabel={[`${stop.position}. ${stop.name}`, kind, price]
                .filter(Boolean)
                .join(', ')}
              style={(state) => ({
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: theme.spacing.md,
                minHeight: 52,
                opacity: state.pressed ? 0.7 : 1,
                backgroundColor: isHovered(state) ? theme.colors.background : 'transparent',
              })}
            >
              <View style={{ width: MARKER, alignItems: 'center', alignSelf: 'stretch' }}>
                {next ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: MARKER / 2,
                      bottom: 0,
                      width: RAIL,
                      backgroundColor: theme.colors.text,
                    }}
                  />
                ) : null}
                <StopMarker position={stop.position} color={stopColor(stop)} />
              </View>

              <View style={{ flex: 1, gap: 2, paddingTop: 2 }}>
                <Text variant="cardTitle" numberOfLines={2}>
                  {stop.name}
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.sm,
                    flexWrap: 'wrap',
                  }}
                >
                  {category ? <CategorySwatch category={category} size={11} /> : null}
                  {kind ? (
                    <Text variant="body" color="textMuted">
                      {kind}
                    </Text>
                  ) : null}
                  {stop.visitMinutes !== undefined ? (
                    <Text variant="body" color="textMuted" style={{ marginLeft: theme.spacing.xs }}>
                      {formatHours(stop.visitMinutes, i18n)}
                    </Text>
                  ) : null}
                </View>
              </View>

              {price ? (
                <View style={{ paddingTop: 2 }}>
                  <PriceTag label={price} />
                </View>
              ) : null}
            </Pressable>

            {next ? (
              <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                <View style={{ width: MARKER, alignItems: 'center' }}>
                  <View
                    style={{
                      width: RAIL,
                      flex: 1,
                      minHeight: 22,
                      backgroundColor: theme.colors.text,
                    }}
                  />
                </View>
                <Text
                  variant="caption"
                  color="textMuted"
                  style={{ paddingVertical: theme.spacing.xs }}
                >
                  {walks.has(next.id)
                    ? format(t.trasa.walk, { minutes: walks.get(next.id)! })
                    : ' '}
                </Text>
              </View>
            ) : null}
          </Fragment>
        );
      })}
    </View>
  );
}
