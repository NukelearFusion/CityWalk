import { View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import type { CategoryId } from '@/types/api';

export function CategoryBadges({ categoryIds }: { categoryIds: CategoryId[] }) {
  const { t } = useI18n();
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
      {categoryIds.map((id) => <Badge key={id} label={t.apiCategories[id]} tone="neutral" />)}
    </View>
  );
}
