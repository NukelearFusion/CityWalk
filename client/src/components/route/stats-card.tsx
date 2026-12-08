import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

export interface StatItem {
  value: string;
  label: string;
}

/** White strip of figures, cells divided by 2px lines: "3.5 h / in total". */
export function StatStrip({ items }: { items: StatItem[] }) {
  const theme = useTheme();

  return (
    <View
      style={{
        flexDirection: 'row',
        borderWidth: theme.borders.base,
        borderColor: theme.colors.text,
        backgroundColor: theme.colors.surface,
      }}
    >
      {items.map((item, index) => (
        <View
          key={item.label}
          style={{
            flex: 1,
            paddingVertical: theme.spacing.md,
            paddingHorizontal: theme.spacing.ms,
            borderLeftWidth: index === 0 ? 0 : theme.borders.base,
            borderLeftColor: theme.colors.text,
            gap: 2,
          }}
        >
          <Text variant="stat" numberOfLines={1}>
            {item.value}
          </Text>
          <Text variant="label" color="textMuted" numberOfLines={1}>
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Older name of the same strip. */
export const StatsCard = StatStrip;
