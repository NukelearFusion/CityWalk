import { Keyboard, Pressable, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/ui/text';
import { useLayout } from '@/hooks/use-layout';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';
import { NavIcon } from './nav-icon';
import { NAV_ITEMS, isActivePath } from './nav-items';
import { navigateToRoot } from '@/lib/navigation';

/**
 * One shared bar outside the stack, including the wizard and result/map screens.
 * Wide web pages keep header navigation; the generation flow also keeps this bar.
 */
export function TabBar() {
  const theme = useTheme();
  const { t } = useI18n();
  const { isWide } = useLayout();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();

  if (isWide && !pathname.startsWith('/plan/')) return null;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t.common.navigation}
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
        const focused = isActivePath(item.href, pathname);
        const color = focused ? theme.colors.accent : theme.colors.textMuted;

        return (
          <Pressable
            key={item.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            aria-selected={focused}
            accessibilityLabel={item.label(t)}
            onPress={() => {
              Keyboard.dismiss();
              if (pathname !== item.href) navigateToRoot(item.href);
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
