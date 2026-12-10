import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './text';
import { useTheme } from '@/theme';

/** Shared cross-platform modal for the overflow menu and explicit confirmations. */
export function ActionDialog({ visible, title, body, onClose, children }: {
  visible: boolean;
  title: string;
  body?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: theme.spacing['2xl'], backgroundColor: theme.colors.scrim }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no-hide-descendants" tabIndex={-1} />
        <View role="dialog" accessibilityViewIsModal accessibilityLabel={title}
          style={{ width: '100%', maxWidth: 420, padding: theme.spacing['2xl'], gap: theme.spacing.lg,
            borderRadius: theme.radius.lg, backgroundColor: theme.colors.background, ...theme.elevation.raised }}>
          <Text variant="title" accessibilityRole="header">{title}</Text>
          {body ? <Text variant="body" color="textMuted">{body}</Text> : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}
