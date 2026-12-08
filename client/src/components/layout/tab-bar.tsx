import { Pressable, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { layout, useTheme } from '@/theme';
import { NavIcon } from './nav-icon';
import { NAV_ITEMS } from './nav-items';

/**
 * Bottom navigation: white bar under a 2px ink rule. The active item carries a
 * 4px blue strip on top and an ink label; AI opens its own full screen.
 */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        minHeight: layout.tabBar + insets.bottom,
        paddingBottom: insets.bottom,
        backgroundColor: theme.colors.surface,
        borderTopWidth: theme.borders.base,
        borderTopColor: theme.colors.text,
      }}
    >
      {NAV_ITEMS.map((item) => {
        const index = state.routes.findIndex((route) => route.name === item.name);
        const route = state.routes[index];
        if (!route && !item.overlay) return null;

        const focused = !item.overlay && state.index === index;
        const color = focused ? theme.colors.text : theme.colors.textMuted;

        const onPress = () => {
          if (item.overlay || !route) {
            router.push(item.href as Href);
            return;
          }
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };

        return (
          <Pressable
            key={item.name}
            accessibilityRole={item.overlay ? 'button' : 'tab'}
            accessibilityState={{ selected: focused }}
            accessibilityLabel={item.label(t)}
            onPress={onPress}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 }}
          >
            {focused ? (
              <View
                style={{
                  position: 'absolute',
                  top: -theme.borders.base,
                  height: 4,
                  width: '56%',
                  backgroundColor: theme.colors.highlight,
                }}
              />
            ) : null}
            <NavIcon name={item.icon} color={color} />
            <Text
              variant="caption"
              numberOfLines={1}
              style={{ color, fontFamily: focused ? theme.fonts.semibold : theme.fonts.medium }}
            >
              {item.label(t)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
