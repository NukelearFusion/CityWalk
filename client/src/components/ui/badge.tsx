import { View } from 'react-native';
import { useTheme } from '@/theme';
import { Text } from './text';

export interface BadgeProps {
  label: string;
  /** `accent` — blush fill with terracotta text ("Example"); `neutral` — muted fill. */
  tone?: 'accent' | 'neutral';
}

export function Badge({ label, tone = 'accent' }: BadgeProps) {
  const theme = useTheme();

  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: theme.spacing.sm + 2,
        paddingVertical: 3,
        borderRadius: theme.radius.full,
        backgroundColor: tone === 'accent' ? theme.tiles.blush : theme.colors.surfaceMuted,
      }}
    >
      <Text
        variant="caption"
        color={tone === 'accent' ? 'eyebrow' : 'text'}
        style={{ fontFamily: theme.fonts.semibold }}
      >
        {label}
      </Text>
    </View>
  );
}
