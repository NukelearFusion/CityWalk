import { View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { categoryColors, useTheme, type CategoryKey } from '@/theme';

const GLYPH: Record<CategoryKey, keyof typeof MaterialCommunityIcons.glyphMap> = {
  sightseeing: 'bank-outline',
  food: 'coffee-outline',
  entertainment: 'ticket-outline',
  nature: 'pine-tree',
};

export const CATEGORY_ORDER: readonly CategoryKey[] = ['sightseeing', 'food', 'entertainment', 'nature'];

/**
 * A white line icon in a square of its category colour. `mix` draws four
 * vertical stripes, one per category.
 */
export function CategoryIcon({
  category,
  size = 36,
}: {
  category: CategoryKey | 'mix';
  size?: number;
}) {
  const theme = useTheme();

  if (category === 'mix') {
    return (
      <View style={{ width: size, height: size, flexDirection: 'row' }}>
        {CATEGORY_ORDER.map((key) => (
          <View key={key} style={{ flex: 1, backgroundColor: theme.categoryColors[key].color }} />
        ))}
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: categoryColors[category].color,
      }}
    >
      <MaterialCommunityIcons
        name={GLYPH[category]}
        size={Math.round(size * 0.6)}
        color="#FFFFFF"
      />
    </View>
  );
}

/** Small colour square shown before a category name. */
export function CategorySwatch({ category, size = 12 }: { category: CategoryKey; size?: number }) {
  return (
    <View style={{ width: size, height: size, backgroundColor: categoryColors[category].color }} />
  );
}
