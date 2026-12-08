import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isHovered } from '@/lib/interaction';
import { useTheme, type CategoryKey } from '@/theme';
import { CategoryIcon } from './category-icon';
import { Text } from './text';

export interface CategoryTileProps {
  category: CategoryKey | 'mix';
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
  /** Full-width row ("A bit of everything") instead of a grid tile. */
  wide?: boolean;
}

const CHECK = 26;

/** Selectable kind of place: icon, title, description and a square checkbox. */
export function CategoryTile({
  category,
  title,
  description,
  selected,
  onPress,
  wide = false,
}: CategoryTileProps) {
  const theme = useTheme();
  const tint = category === 'mix' ? theme.colors.surface : theme.categoryColors[category].tint;

  const check = (
    <View
      style={{
        width: CHECK,
        height: CHECK,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: theme.borders.base,
        borderColor: selected ? theme.colors.text : theme.colors.border,
        backgroundColor: selected ? theme.colors.text : theme.colors.surface,
      }}
    >
      {selected ? <Ionicons name="checkmark" size={18} color={theme.colors.onAccent} /> : null}
    </View>
  );

  const copy = (
    <View style={{ gap: 2, flex: wide ? 1 : undefined }}>
      <Text variant="cardTitle">{title}</Text>
      <Text variant="caption" color="textMuted">
        {description}
      </Text>
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${description}`}
      style={(state) => ({
        flex: 1,
        flexDirection: wide ? 'row' : 'column',
        alignItems: wide ? 'center' : 'stretch',
        justifyContent: wide ? 'flex-start' : 'space-between',
        gap: wide ? theme.spacing.lg : theme.spacing.md,
        padding: theme.spacing.lg,
        minHeight: wide ? undefined : 156,
        borderWidth: theme.borders.base,
        borderColor: selected || isHovered(state) ? theme.colors.text : theme.colors.border,
        backgroundColor: selected ? tint : theme.colors.surface,
      })}
    >
      {wide ? (
        <>
          <CategoryIcon category={category} size={44} />
          {copy}
          {check}
        </>
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
            }}
          >
            <CategoryIcon category={category} size={44} />
            {check}
          </View>
          {copy}
        </>
      )}
    </Pressable>
  );
}
