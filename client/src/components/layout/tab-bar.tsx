import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Text } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import { NavIcon } from './nav-icon';
import { NAV_ITEMS } from './nav-items';

/**
 * Bottom navigation from the mockup. On wide web screens the site header takes
 * over navigation, so the bar renders nothing there.
 */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const { isWide } = useLayout();
  const insets = useSafeAreaInsets();

  if (isWide) return null;

  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: theme.colors.background,
        borderTopWidth: 1,
        borderTopColor: theme.colors.border,
        paddingTop: theme.spacing.sm,
        paddingBottom: Math.max(insets.bottom, theme.spacing.sm),
      }}
    >
      {NAV_ITEMS.map((item) => {
        const index = state.routes.findIndex((route) => route.name === item.name);
        const route = state.routes[index];
        if (!route) return null;

        const focused = state.index === index;
        const color = focused ? theme.colors.accent : theme.colors.textMuted;

        return (
          <Pressable
            key={item.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={item.label(t)}
            onPress={() => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: theme.spacing.md,
              borderTopWidth: 3, borderTopColor: focused ? theme.colors.accent : 'transparent',
              marginTop: -theme.spacing.sm - 1 }}
          >
            <NavIcon name={item.icon} color={color} active={focused} />
            <Text
              variant="caption"
              style={{
                color,
                fontSize: 11,
                fontFamily: focused ? theme.fonts.semibold : theme.fonts.medium,
              }}
            >
              {item.label(t)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
