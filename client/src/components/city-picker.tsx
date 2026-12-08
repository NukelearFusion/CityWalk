import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/ui/text';
import { useCities } from '@/api/queries';
import { useSelectedCity } from '@/context/city';
import { useI18n } from '@/i18n';
import { isHovered } from '@/lib/interaction';
import { useTheme } from '@/theme';

/** Two-letter label used in the pill ("Poznań, PL"). */
function countryCode(country: string): string {
  return country === 'Polska' || country === 'Poland' ? 'PL' : country.slice(0, 2).toUpperCase();
}

/** The "Poznań, PL ⌄" pill and the list it opens. */
export function CityPicker() {
  const theme = useTheme();
  const { t } = useI18n();
  const { city, setSlug } = useSelectedCity();
  const { data } = useCities();
  const [open, setOpen] = useState(false);

  const label = city ? city.name : t.common.chooseCity;
  const accessibilityLabel = city
    ? `${t.common.chooseCity}: ${city.name}, ${countryCode(city.country)}`
    : t.common.chooseCity;

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={(state) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          paddingHorizontal: theme.spacing.lg,
          height: 48,
          backgroundColor: isHovered(state) ? theme.colors.background : theme.colors.surface,
          borderWidth: theme.borders.base,
          borderColor: theme.colors.text,
        })}
      >
        <Text variant="bodyStrong" style={{ fontSize: 16 }}>{label}</Text>
        <Ionicons name="chevron-down" size={18} color={theme.colors.text} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          onPress={() => setOpen(false)}
          accessibilityLabel={t.common.close}
          style={{
            flex: 1,
            backgroundColor: 'rgba(26, 29, 61, 0.4)',
            alignItems: 'center',
            justifyContent: 'center',
            padding: theme.spacing.xl,
          }}
        >
          <Pressable
            // Stops a tap on the sheet itself from closing it.
            onPress={() => undefined}
            style={{
              width: '100%',
              maxWidth: 380,
              backgroundColor: theme.colors.surface,
              borderWidth: theme.borders.base,
              borderColor: theme.colors.text,
              padding: theme.spacing.lg,
              gap: theme.spacing.xs,
            }}
          >
            <Text variant="heading" style={{ padding: theme.spacing.sm }}>
              {t.common.chooseCity}
            </Text>

            {(data ?? []).map((item) => {
              const active = item.slug === city?.slug;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    setSlug(item.slug);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={(state) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: theme.spacing.md,
                    minHeight: 44,
                    backgroundColor:
                      active || isHovered(state) ? theme.colors.accentSoft : 'transparent',
                  })}
                >
                  <View>
                    <Text variant="bodyStrong">{item.name}</Text>
                    <Text variant="caption" color="textMuted">
                      {item.country}
                    </Text>
                  </View>
                  {active ? (
                    <Ionicons name="checkmark" size={22} color={theme.colors.text} />
                  ) : null}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
