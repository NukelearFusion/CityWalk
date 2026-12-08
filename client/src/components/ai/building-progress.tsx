import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

const SEGMENTS = 3;
const STEP_MS = 520;

/**
 * Loading state of AI mode: three 6px segments filling in turn, with
 * "Building your route…". With reduced motion the bars stay still.
 */
export function BuildingProgress({ label }: { label: string }) {
  const theme = useTheme();
  const [progress] = useState(() => new Animated.Value(0));
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduced(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: SEGMENTS + 1,
        duration: STEP_MS * (SEGMENTS + 1),
        easing: Easing.linear,
        useNativeDriver: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, reduced]);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={{ gap: theme.spacing.ms, alignSelf: 'stretch', maxWidth: '85%' }}
    >
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs, width: 180 }}>
        {Array.from({ length: SEGMENTS }, (_, index) => (
          <View key={index} style={{ flex: 1, height: 6, backgroundColor: theme.colors.border, overflow: 'hidden' }}>
            <Animated.View
              style={{
                height: 6,
                backgroundColor: theme.colors.text,
                width: reduced
                  ? index === 0
                    ? '100%'
                    : '0%'
                  : progress.interpolate({
                      inputRange: [index, index + 1],
                      outputRange: ['0%', '100%'],
                      extrapolate: 'clamp',
                    }),
              }}
            />
          </View>
        ))}
      </View>
      <Text variant="body" color="textMuted">
        {label}
      </Text>
    </View>
  );
}
