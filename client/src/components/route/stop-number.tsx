import { View } from 'react-native';
import { Text } from '@/components/ui/text';
import type { CategoryId } from '@/types/api';
import { useTheme } from '@/theme';

export interface StopNumberProps {
  position: number;
  categoryId?: CategoryId;
  size?: number;
  /** White ring, used where the marker sits on a map or a coloured surface. */
  ringed?: boolean;
}

/** Category-colored stop disc, shared by the timeline and native map. */
export function StopNumber({ position, categoryId, size = 26, ringed = false }: StopNumberProps) {
  const theme = useTheme();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: categoryId ? theme.categoryPalette[categoryId].marker : theme.colors.accent,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ringed ? 2 : 0,
        borderColor: theme.colors.surface,
      }}
    >
      <Text
        variant="bodyStrong"
        color="onAccent"
        style={{ fontSize: size * 0.46, lineHeight: size * 0.6 }}
      >
        {position}
      </Text>
    </View>
  );
}
