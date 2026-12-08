import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme';

export interface SegmentedProgressProps {
  total: number;
  /** Segments filled with ink, counted from the start. */
  done: number;
  /** One more segment after the done ones, in this colour (the current stop). */
  currentColor?: string;
  style?: StyleProp<ViewStyle>;
}

/** N bars, 6px high, 4px apart: done in ink, the rest in the line colour. */
export function SegmentedProgress({ total, done, currentColor, style }: SegmentedProgressProps) {
  const theme = useTheme();

  return (
    <View
      style={[{ flexDirection: 'row', gap: theme.spacing.xs }, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: done + (currentColor ? 1 : 0) }}
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            height: 6,
            backgroundColor:
              index < done
                ? theme.colors.text
                : index === done && currentColor
                  ? currentColor
                  : theme.colors.border,
          }}
        />
      ))}
    </View>
  );
}
