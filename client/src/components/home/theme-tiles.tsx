import { Pressable, View } from 'react-native';
import { CategoryIcon } from '@/components/ui/category-icon';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { CATEGORY_IDS } from '@/lib/generator';
import { isHovered } from '@/lib/interaction';
import { useTheme } from '@/theme';
import type { CategoryId } from '@/types/api';

/** "Start from a theme": four square tiles in a row. */
export function ThemeTiles({ onSelect }: { onSelect: (category: CategoryId) => void }) {
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.ms }}>
      {CATEGORY_IDS.map((category) => (
        <Pressable
          key={category}
          onPress={() => onSelect(category)}
          accessibilityRole="button"
          accessibilityLabel={t.interests[category].title}
          style={(state) => ({
            flex: 1,
            minHeight: 84,
            justifyContent: 'space-between',
            gap: theme.spacing.sm,
            padding: theme.spacing.ms,
            borderWidth: theme.borders.base,
            borderColor: theme.colors.text,
            backgroundColor:
              isHovered(state) || state.pressed ? theme.colors.background : theme.colors.surface,
          })}
        >
          <CategoryIcon category={category} size={34} />
          <Text variant="bodyStrong" numberOfLines={2} style={{ lineHeight: 18 }}>
            {t.interests[category].theme}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
