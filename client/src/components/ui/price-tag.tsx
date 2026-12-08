import { View } from 'react-native';
import { useTheme } from '@/theme';
import { Text } from './text';

/** "Free", "~40 zł" in a thin ink frame. */
export function PriceTag({ label }: { label: string }) {
  const theme = useTheme();

  return (
    <View
      style={{
        alignSelf: 'flex-start',
        borderWidth: theme.borders.thin,
        borderColor: theme.colors.text,
        paddingHorizontal: 8,
        paddingVertical: 3,
        backgroundColor: theme.colors.surface,
      }}
    >
      <Text variant="captionStrong">{label}</Text>
    </View>
  );
}
