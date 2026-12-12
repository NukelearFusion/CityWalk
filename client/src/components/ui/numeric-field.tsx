import { useState } from 'react';
import { Keyboard, TextInput, View } from 'react-native';
import { useTheme } from '@/theme';

/** Native inputs use explicit height and no Text line-height or Android font padding. */
export function NumericField({ value, onChangeText, label, disabled = false, invalid = false, large = false }: {
  value: string;
  onChangeText: (value: string) => void;
  label: string;
  disabled?: boolean;
  invalid?: boolean;
  large?: boolean;
}) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ borderWidth: 1.5, borderColor: invalid ? theme.colors.danger : focused ? theme.colors.accent : theme.colors.border,
      borderRadius: theme.radius.md, backgroundColor: theme.colors.surface, opacity: disabled ? 0.55 : 1 }}>
      <TextInput value={value} onChangeText={onChangeText} accessibilityLabel={label} editable={!disabled}
        inputMode="numeric" returnKeyType="done" onSubmitEditing={() => Keyboard.dismiss()}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={{ height: large ? 64 : 56, paddingHorizontal: theme.spacing.lg, paddingVertical: 0,
          fontFamily: theme.fonts.bold, fontSize: large ? 28 : 18, includeFontPadding: false,
          textAlignVertical: 'center', color: theme.colors.text }} />
    </View>
  );
}
