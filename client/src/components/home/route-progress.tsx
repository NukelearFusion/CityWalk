import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useI18n } from '@/i18n';
import { useTheme } from '@/theme';

export interface RouteStation {
  label: string;
  /** Current choice, or "Not set" / "Any". */
  value: string;
  done: boolean;
  onPress: () => void;
}

export interface RouteProgressProps {
  stations: RouteStation[];
  /** The station to fill in next; `undefined` once every required one is set. */
  current: number | undefined;
  action: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };
  /** Why the last attempt failed, shown above the button. */
  error?: string;
}

const DOT = 26;
const LINE = 4;

/** "Your route so far": the four planner steps as stations on a line. */
export function RouteProgress({ stations, current, action, error }: RouteProgressProps) {
  const theme = useTheme();
  const { t, format } = useI18n();
  const doneCount = stations.filter((station) => station.done).length;

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderWidth: theme.borders.base,
        borderColor: theme.colors.text,
        padding: theme.spacing.xl,
        gap: theme.spacing.xl,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="heading">{t.trasa.progressTitle}</Text>
        <Text variant="body" color="textMuted">
          {format(t.trasa.progressCount, { count: doneCount })}
        </Text>
      </View>

      <View style={{ flexDirection: 'row' }}>
        {stations.map((station, index) => {
          const isCurrent = index === current;
          const isLast = index === stations.length - 1;
          const reached = current === undefined ? station.done : index < current;

          return (
            <Pressable
              key={station.label}
              onPress={station.onPress}
              accessibilityRole="button"
              accessibilityLabel={`${station.label}: ${station.value}`}
              accessibilityState={{ selected: isCurrent }}
              style={{ flex: 1, gap: theme.spacing.md, minHeight: 44 }}
            >
              {!isLast ? (
                // Rail from this station's centre to the next one's.
                <View
                  style={{
                    position: 'absolute',
                    top: (DOT - LINE) / 2,
                    left: DOT / 2,
                    width: '100%',
                    height: LINE,
                    backgroundColor: reached ? theme.colors.text : theme.colors.border,
                  }}
                />
              ) : null}
              <View
                style={{
                  width: DOT,
                  height: DOT,
                  borderRadius: DOT / 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: station.done && !isCurrent ? theme.colors.text : theme.colors.surface,
                  borderWidth: isCurrent ? 5 : station.done ? 0 : 3,
                  borderColor: isCurrent ? theme.colors.highlight : theme.colors.border,
                }}
              >
                {station.done && !isCurrent ? (
                  <Ionicons name="checkmark" size={15} color={theme.colors.onAccent} />
                ) : null}
              </View>
              <View style={{ gap: 2, paddingRight: theme.spacing.xs }}>
                <Text variant="body" color="textMuted">
                  {station.label}
                </Text>
                <Text
                  variant="bodyStrong"
                  color={isCurrent ? 'highlight' : station.done ? 'text' : 'textMuted'}
                >
                  {station.value}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        label={action.busy ? t.plan.generating : action.label}
        onPress={action.onPress}
        disabled={action.busy || action.disabled}
      />
    </View>
  );
}
