import { useWindowDimensions, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

export interface StatItem { value: string; label: string }

/** Primary figures form the compact reference row; all additional API figures remain visible. */
export function StatsCard({ items }: { items: StatItem[] }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View style={{ borderTopWidth: 1, borderBottomWidth: 1, borderColor: theme.colors.border }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: theme.spacing.md, paddingVertical: theme.spacing.md }}>
        {items.slice(0, 4).map((item) => (
          <View key={item.label} style={{ width: width < 360 ? '50%' : '25%', gap: 2, paddingRight: theme.spacing.xs }}>
            <Text variant="sectionTitle" style={{ fontSize: item.value.length > 7 ? 15 : 18, lineHeight: 24, flexShrink: 1 }}>{item.value}</Text>
            <Text variant="label" color="textMuted" style={{ fontSize: 10 }}>{item.label}</Text>
          </View>
        ))}
      </View>
      {items.length > 4 ? <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: theme.colors.border, paddingVertical: theme.spacing.sm, gap: theme.spacing.lg }}>
        {items.slice(4).map((item) => <View key={item.label} style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" style={{ fontFamily: theme.fonts.bold }}>{item.value}</Text>
          <Text variant="label" color="textMuted" style={{ fontSize: 10 }}>{item.label}</Text>
        </View>)}
      </View> : null}
    </View>
  );
}
