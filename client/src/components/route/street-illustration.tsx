import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '@/theme';

const WIDTH = 390;
const HEIGHT = 280;
const GROUND = 262;
const HOUSE = 82;

/** Façade fills: pale versions of the category colours. */
const FILLS = ['#F1C9BF', '#CDD1F4', '#DCCBF0', '#C9E4D4', '#F1C9BF'];
/** Alternating roofs, as on Poznań's Old Market Square. */
const GABLES = [true, false, true, true, false];
const TOPS = [72, 56, 76, 52, 102];

function roof(x: number, top: number, gable: boolean): string {
  const left = x;
  const right = x + HOUSE;
  const eaves = top + 34;
  if (gable) return `M${left} ${GROUND} V${eaves} L${x + HOUSE / 2} ${top} L${right} ${eaves} V${GROUND} Z`;
  // Stepped gable.
  const step = HOUSE / 6;
  return [
    `M${left} ${GROUND} V${eaves + 12}`,
    `H${left + step} V${eaves - 4} H${left + step * 2} V${top}`,
    `H${right - step * 2} V${eaves - 4} H${right - step} V${eaves + 12} H${right} V${GROUND} Z`,
  ].join(' ');
}

/** Row of town houses standing in for a stop photo. Decorative. */
export function StreetIllustration({ height = HEIGHT }: { height?: number }) {
  return (
    <Svg
      width="100%"
      height={height}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
    >
      <Rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="#DDE1F5" />
      {FILLS.map((fill, index) => {
        const x = -14 + index * (HOUSE - 1);
        const top = TOPS[index]!;
        return (
          <Path key={`h${index}`} d={roof(x, top, GABLES[index]!)} fill={fill} stroke={colors.text} strokeWidth={3} strokeLinejoin="round" />
        );
      })}
      {FILLS.map((_, index) => {
        const x = -14 + index * (HOUSE - 1);
        const windowsTop = TOPS[index]! + 56;
        const rows = [0, 1, 2].filter((row) => windowsTop + row * 34 + 22 < GROUND - 40);
        return rows.flatMap((row) =>
          [0, 1].map((column) => (
            <Rect
              key={`w${index}-${row}-${column}`}
              x={x + 20 + column * 30}
              y={windowsTop + row * 34}
              width={12}
              height={22}
              fill={colors.text}
            />
          )),
        );
      })}
      {FILLS.map((_, index) => {
        const x = -14 + index * (HOUSE - 1);
        return <Rect key={`d${index}`} x={x + HOUSE / 2 - 9} y={GROUND - 30} width={18} height={30} fill={colors.text} />;
      })}
      <Rect x={0} y={GROUND} width={WIDTH} height={4} fill={colors.text} />
      <Rect x={0} y={GROUND + 4} width={WIDTH} height={HEIGHT - GROUND - 4} fill={colors.background} />
    </Svg>
  );
}
