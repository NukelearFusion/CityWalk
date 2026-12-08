import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { isHovered } from '@/lib/interaction';
import { useTheme } from '@/theme';
import { Text } from './text';

export interface SegmentedControlProps<T extends string> {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Equal buttons inside a 2px ink frame; the active one is filled with ink. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
}: SegmentedControlProps<T>) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          flexDirection: 'row',
          borderWidth: theme.borders.base,
          borderColor: theme.colors.text,
          backgroundColor: theme.colors.surface,
        },
        style,
      ]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.label}
            style={(state) => ({
              flex: 1,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active
                ? theme.colors.text
                : isHovered(state) || state.pressed
                  ? theme.colors.background
                  : theme.colors.surface,
            })}
          >
            <Text
              variant="button"
              style={{ color: active ? theme.colors.onAccent : theme.colors.text }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
