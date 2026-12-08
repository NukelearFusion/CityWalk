import type { ReactNode } from 'react';
import { View } from 'react-native';
import { layout, useTheme } from '@/theme';
import { Text } from './text';

export interface TopBarProps {
  left?: ReactNode;
  /** Centred caption ("Poznań, made for you") or any node. */
  title?: ReactNode;
  right?: ReactNode;
}

/** 44px bar at the top of a screen: back button, caption or progress, action. */
export function TopBar({ left, title, right }: TopBarProps) {
  const theme = useTheme();

  return (
    <View
      style={{
        minHeight: layout.topBar,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.lg,
      }}
    >
      {left ?? null}
      <View style={{ flex: 1 }}>
        {typeof title === 'string' ? (
          <Text variant="body" color="textMuted" numberOfLines={1} align="center">
            {title}
          </Text>
        ) : (
          title
        )}
      </View>
      {right ?? null}
    </View>
  );
}
