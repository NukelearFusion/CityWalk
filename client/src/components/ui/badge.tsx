import { View } from 'react-native';
import { useTheme } from '@/theme';
import { Text } from './text';

export interface BadgeProps {
  label: string;
  /** `cta` — blush fill with terracotta text ("Example"); `neutral` — muted fill. */
  tone?: 'cta' | 'neutral';
}

export function Badge({ label, tone = 'cta' }: BadgeProps) {
  const theme = useTheme();

  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: theme.spacing.sm + 2,
        paddingVertical: 3,
        borderWidth: theme.borders.thin,
        borderColor: tone === 'cta' ? theme.colors.text : theme.colors.border,
        backgroundColor: theme.colors.surface,
      }}
    >
      <Text
        variant="caption"
        color={tone === 'cta' ? 'text' : 'textMuted'}
        style={{ fontFamily: theme.fonts.semibold }}
      >
        {label}
      </Text>
    </View>
  );
}
