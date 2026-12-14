import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import type { CategoryId } from '@/types/api';

/** Semantic category labels, shared by lists, detail screens and the map legend. */
export function CategoryBadges({ categoryIds, dots = false }: { categoryIds: CategoryId[]; dots?: boolean }) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.sm, rowGap: theme.spacing.xs }}>
      {categoryIds.map((id) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          {dots ? <View style={{ width: 8, height: 8, borderRadius: theme.radius.full, backgroundColor: theme.categoryPalette[id].marker }} /> : null}
          <Text variant="caption" style={{ color: theme.categoryPalette[id].ink, fontFamily: theme.fonts.bold }}>{t.apiCategories[id]}</Text>
        </View>
      ))}
    </View>
  );
}
