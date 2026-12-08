import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isHovered } from '@/lib/interaction';
import { useTheme } from '@/theme';
import { Text } from './text';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  /**
   * `primary` — ink fill, white text: the main action of a screen.
   * `secondary` — white with an ink outline, next to a primary one.
   * `cta` and `outline` are older names for the same two looks.
   */
  variant?: 'primary' | 'secondary' | 'cta' | 'outline';
  size?: 'md' | 'lg';
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** 52px square-cornered button. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  style,
}: ButtonProps) {
  const theme = useTheme();
  const { colors } = theme;
  const filled = variant === 'primary' || variant === 'cta';
  const fg = filled ? colors.onAccent : colors.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={(state) => [
        {
          minHeight: 52,
          paddingHorizontal: theme.spacing.xl,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: theme.borders.base,
          borderColor: colors.text,
          backgroundColor: filled
            ? state.pressed || isHovered(state)
              ? colors.accentPressed
              : colors.accent
            : state.pressed || isHovered(state)
              ? colors.background
              : colors.surface,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
        <Text variant="button" style={{ color: fg }} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
