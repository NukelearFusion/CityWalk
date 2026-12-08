import type { ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isHovered } from '@/lib/interaction';
import { HIT_SLOP_SIZE, useTheme } from '@/theme';

export interface IconButtonProps {
  icon?: keyof typeof Ionicons.glyphMap;
  /** Custom glyph instead of an Ionicons name. */
  children?: ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  /** Square side, 40–52px. */
  size?: number;
  /** Kept for older call sites; every icon button now has the same look. */
  variant?: 'surface' | 'outline';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** White square with a 2px ink outline. */
export function IconButton({
  icon,
  children,
  onPress,
  accessibilityLabel,
  size = HIT_SLOP_SIZE,
  disabled = false,
  style,
}: IconButtonProps) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      // A 40px square still gets a 44px target.
      hitSlop={Math.max(0, (HIT_SLOP_SIZE - size) / 2)}
      style={(state) => [
        {
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: theme.borders.base,
          borderColor: theme.colors.text,
          backgroundColor:
            state.pressed || isHovered(state) ? theme.colors.background : theme.colors.surface,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {children ?? (icon ? <Ionicons name={icon} size={20} color={theme.colors.text} /> : null)}
    </Pressable>
  );
}
