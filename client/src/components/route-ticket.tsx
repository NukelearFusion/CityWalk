import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { formatDistance, formatHours } from '@/lib/format';
import { isHovered } from '@/lib/interaction';
import { categoryColors, useTheme, type CategoryKey } from '@/theme';

export interface RouteTicketProps {
  title: string;
  /** Colour of each stop, in order, for the mini line. */
  stopCategories: (CategoryKey | undefined)[];
  durationMinutes: number;
  distanceMeters: number;
  costPln: number;
  onPress?: () => void;
  accessibilityLabel?: string;
}

const DOT = 14;
const DASHES = 24;

/**
 * A route as a ticket: name, a mini line of coloured stops and the figures;
 * the stop count sits on a stub behind a dashed tear line.
 */
export function RouteTicket({
  title,
  stopCategories,
  durationMinutes,
  distanceMeters,
  costPln,
  onPress,
  accessibilityLabel,
}: RouteTicketProps) {
  const theme = useTheme();
  const i18n = useI18n();
  const { t, format } = i18n;

  const content = (
    <>
      <View style={{ flex: 1, padding: theme.spacing.lg, gap: theme.spacing.md }}>
        <Text variant="cardTitle" numberOfLines={2}>
          {title}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {stopCategories.map((category, index) => (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'center', flex: index === 0 ? 0 : 1 }}>
              {index > 0 ? (
                <View style={{ flex: 1, height: 3, backgroundColor: theme.colors.text }} />
              ) : null}
              <View
                style={{
                  width: DOT,
                  height: DOT,
                  borderRadius: DOT / 2,
                  borderWidth: theme.borders.base,
                  borderColor: theme.colors.text,
                  backgroundColor: category ? categoryColors[category].color : theme.colors.text,
                }}
              />
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.lg, rowGap: 2 }}>
          <Text variant="bodyStrong">{formatHours(durationMinutes, i18n)}</Text>
          <Text variant="bodyStrong">
            {formatDistance(distanceMeters, i18n)}{' '}
            <Text variant="body" color="textMuted">
              {t.trasa.onFoot}
            </Text>
          </Text>
          <Text variant="bodyStrong">{format(t.units.approxCurrency, { value: costPln })}</Text>
        </View>
      </View>

      {/* Tear line: drawn dashes, since a dashed single side is not portable. */}
      <View style={{ width: theme.borders.base, alignSelf: 'stretch', overflow: 'hidden' }}>
        {/* Absolute, so the dashes never make the ticket taller. */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, gap: 5 }}>
          {Array.from({ length: DASHES }, (_, index) => (
            <View key={index} style={{ height: 8, backgroundColor: theme.colors.text }} />
          ))}
        </View>
      </View>

      <View style={{ width: 84, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.sm }}>
        <Text style={{ fontFamily: theme.fonts.bold, fontSize: 34, lineHeight: 38 }}>
          {stopCategories.length}
        </Text>
        <Text variant="body" color="textMuted">
          {t.trasa.stopsWord}
        </Text>
      </View>
    </>
  );

  const frame = {
    flexDirection: 'row' as const,
    borderWidth: theme.borders.base,
    borderColor: theme.colors.text,
    backgroundColor: theme.colors.surface,
  };

  if (!onPress) return <View style={frame}>{content}</View>;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={(state) => [
        frame,
        (isHovered(state) || state.pressed) && { backgroundColor: theme.colors.background },
      ]}
    >
      {content}
    </Pressable>
  );
}
