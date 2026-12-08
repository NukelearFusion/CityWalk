import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

const POINTER = 'M256 100L277 162L235 162Z';

/** The compass-rose mark. Also used as the AI mode icon. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
      <Circle
        cx={256}
        cy={256}
        r={196}
        fill="none"
        stroke="#1A1D3D"
        strokeWidth={32}
        strokeDasharray="238 70"
        strokeDashoffset={-35}
      />
      <Path d="M256 4L284 228L256 256L228 228Z" fill="#2F45D8" />
      <Path d="M508 256L284 284L256 256L284 228Z" fill="#D23B22" />
      <Path d="M256 508L228 284L256 256L284 284Z" fill="#1A7F50" />
      <Path d="M4 256L228 228L256 256L228 284Z" fill="#7B3FC4" />
      <G fill="#1A1D3D">
        <Path d={POINTER} transform="rotate(45 256 256)" />
        <Path d={POINTER} transform="rotate(135 256 256)" />
        <Path d={POINTER} transform="rotate(225 256 256)" />
        <Path d={POINTER} transform="rotate(315 256 256)" />
      </G>
    </Svg>
  );
}

/** Mark and the word "Trasa". */
export function Logo() {
  const theme = useTheme();

  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel="Trasa"
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.ms }}
    >
      <LogoMark />
      <Text style={{ fontFamily: theme.fonts.bold, fontSize: 20, lineHeight: 24 }}>Trasa</Text>
    </View>
  );
}
