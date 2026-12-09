import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

export interface StatItem {
  value: string;
  label: string;
}

/** "3.5 h / duration · 3.1 km / walking · …" — the row of route figures. */
export function StatsCard({ items }: { items: StatItem[] }) {
  const theme = useTheme();

  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        rowGap: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.colors.border,
        paddingHorizontal: theme.spacing.sm,
      }}
    >
      {items.map((item, index) => (
        <View key={item.label} style={{ flexGrow: 1, flexBasis: items.length > 4 ? (index < 4 ? '25%' : '50%') : 0, alignItems: 'flex-start', gap: 2 }}>
          <Text variant="heading" style={{ fontSize: 19, lineHeight: 24 }}>
            {item.value}
          </Text>
          <Text variant="label" color="textMuted">
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
