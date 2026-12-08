import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LogoMark } from '@/components/layout/logo';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';

/**
 * Entry to AI mode on Home: a 52px field with the compass rose. Submitting it,
 * or pressing the arrow, opens AI mode and carries the text into the chat.
 */
export function AiEntry() {
  const theme = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const [text, setText] = useState('');

  const open = () => {
    const message = text.trim();
    router.push(message ? { pathname: '/ai', params: { q: message } } : '/ai');
    setText('');
  };

  return (
    <View
      style={{
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingLeft: theme.spacing.md,
        borderWidth: theme.borders.base,
        borderColor: theme.colors.text,
        backgroundColor: theme.colors.surface,
      }}
    >
      <LogoMark size={24} />
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={open}
        placeholder={t.trasa.aiPlaceholder}
        placeholderTextColor={theme.colors.textMuted}
        accessibilityLabel={t.trasa.aiPlaceholder}
        returnKeyType="send"
        style={{
          flex: 1,
          minHeight: 48,
          color: theme.colors.text,
          fontFamily: theme.fonts.regular,
          fontSize: 15,
        }}
      />
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={t.ai.title}
        style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name="arrow-forward" size={22} color={theme.colors.text} />
      </Pressable>
    </View>
  );
}
