import type { ReactNode } from 'react';
import { Animated } from 'react-native';
import { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { MascotKind, MascotMood } from '../../domain';

/**
 * Dibujo de la mascota (lienzo de 160×180). Solo dibuja: las animaciones de todo el cuerpo
 * las hace <Mascot>. `wave` es el ángulo del brazo que saluda (Animated, en grados).
 */

const INK = '#10212A';
const LCD_INK = '#1E4D3A';
const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedSweat = Animated.createAnimatedComponent(Path);

type Face = 'happy' | 'tired' | 'worried' | 'waiting' | 'sleepy';
const FACE: Record<MascotMood, Face> = {
  happy: 'happy', proud: 'happy', tired: 'tired', worried: 'worried', waiting: 'waiting', sleepy: 'sleepy',
};

function Eyes({ c1, c2, cy, face, lcd, blink, look = 0 }: {
  c1: number; c2: number; cy: number; face: Face; lcd?: boolean; blink: boolean; look?: number;
}) {
  const ink = lcd ? LCD_INK : INK;
  return (
    <>
      {[c1, c2].map((cx) => {
        const closed = face === 'tired' || face === 'sleepy' || blink;
        if (closed) {
          // Cansada: párpados caídos. Dormida o parpadeando: arquito.
          const d = face === 'tired' ? `M${cx - 6} ${cy - 1} Q${cx} ${cy + 5} ${cx + 6} ${cy - 1}` : `M${cx - 6} ${cy} Q${cx} ${cy + 4} ${cx + 6} ${cy}`;
          return <Path key={cx} d={d} fill="none" stroke={ink} strokeWidth={3} strokeLinecap="round" />;
        }
        const left = cx < (c1 + c2) / 2;
        const brow = face === 'worried'
          ? <Path d={`M${left ? cx - 6 : cx + 6} ${cy - 9} L${left ? cx + 5 : cx - 5} ${cy - 13}`} stroke={ink} strokeWidth={2.6} strokeLinecap="round" />
          : null;
        const lookUp = face === 'waiting' ? -2 : face === 'worried' ? 2 : 1;
        if (lcd) {
          return (
            <G key={cx}>
              <Ellipse cx={cx + look} cy={cy + (face === 'waiting' ? -1 : 0)} rx={4} ry={face === 'worried' ? 5 : 6} fill={ink} />
              {brow}
            </G>
          );
        }
        const r = face === 'worried' || face === 'waiting' ? 8 : 7;
        return (
          <G key={cx}>
            <Circle cx={cx} cy={cy} r={r} fill="#FFFFFF" />
            <Circle cx={cx + (face === 'happy' ? 1 : 0) + look} cy={cy + lookUp} r={face === 'worried' ? 3 : 3.6} fill={ink} />
            {face === 'happy' ? <Circle cx={cx + 2 + look} cy={cy - 1} r={1.2} fill="#FFFFFF" /> : null}
            {brow}
          </G>
        );
      })}
    </>
  );
}

function Mouth({ cx, cy, face, lcd }: { cx: number; cy: number; face: Face; lcd?: boolean }) {
  const ink = lcd ? LCD_INK : INK;
  switch (face) {
    case 'happy':
      return (
        <>
          <Path d={`M${cx - 9} ${cy} Q${cx} ${cy + 13} ${cx + 9} ${cy}Z`} fill={ink} />
          {lcd ? null : <Path d={`M${cx - 4} ${cy + 6} Q${cx} ${cy + 3} ${cx + 4} ${cy + 6} Q${cx} ${cy + 9} ${cx - 4} ${cy + 6}`} fill="#FF8A8F" />}
        </>
      );
    case 'tired':
      return <Path d={`M${cx - 7} ${cy + 4} L${cx + 7} ${cy + 4}`} stroke={ink} strokeWidth={3} strokeLinecap="round" />;
    case 'worried':
      return <Path d={`M${cx - 9} ${cy + 5} q3 -4 6 0 t6 0 t6 0`} fill="none" stroke={ink} strokeWidth={2.6} strokeLinecap="round" />;
    case 'waiting':
      return <Ellipse cx={cx} cy={cy + 4} rx={3.5} ry={4} fill={ink} />;
    case 'sleepy':
      return <Ellipse cx={cx} cy={cy + 4} rx={4} ry={2.5} fill={ink} />;
  }
}

function Cheeks({ a, b, y, face }: { a: number; b: number; y: number; face: Face }) {
  if (face !== 'happy' && face !== 'sleepy') return null;
  return (
    <>
      <Ellipse cx={a} cy={y} rx={6} ry={3.5} fill="#FF9AA8" opacity={0.7} />
      <Ellipse cx={b} cy={y} rx={6} ry={3.5} fill="#FF9AA8" opacity={0.7} />
    </>
  );
}

/** Adornos alrededor de la cabeza: gotita de sudor, temblor, estrellitas, signo de pregunta o "zzz". */
function Extras({ mood, x, y, sweat }: { mood: MascotMood; x: number; y: number; sweat?: Animated.Value }) {
  if (mood === 'tired') {
    return (
      <AnimatedSweat
        d={`M${x + 14} ${y + 6} q-5 8 0 11 q5 -3 0 -11Z`}
        fill="#6CB8EE"
        opacity={sweat ? sweat.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }) : 1}
        translateY={sweat ? sweat.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }) : 0}
      />
    );
  }
  if (mood === 'worried') {
    return (
      <>
        <Path d={`M${x + 2} ${y - 2} l6 -3 M${x + 3} ${y + 6} l7 0`} stroke="#E5484D" strokeWidth={2.4} strokeLinecap="round" />
        <Path d={`M${158 - x} ${y - 2} l-6 -3 M${157 - x} ${y + 6} l-7 0`} stroke="#E5484D" strokeWidth={2.4} strokeLinecap="round" />
      </>
    );
  }
  if (mood === 'proud') {
    const star = (sx: number, sy: number, s: number, c: string) => (
      <Path key={`${sx}-${sy}`} d={`M${sx} ${sy - s} L${sx + s * 0.3} ${sy - s * 0.3} L${sx + s} ${sy} L${sx + s * 0.3} ${sy + s * 0.3} L${sx} ${sy + s} L${sx - s * 0.3} ${sy + s * 0.3} L${sx - s} ${sy} L${sx - s * 0.3} ${sy - s * 0.3}Z`} fill={c} />
    );
    return <>{[star(x, y, 7, '#F5B451'), star(160 - x, y + 10, 5, '#7CF0A9'), star(160 - x - 8, y - 18, 4, '#F5B451')]}</>;
  }
  if (mood === 'waiting') {
    return <SvgText x={160 - x} y={y + 4} fontSize={22} fontWeight="800" fill="#7C5CD6" textAnchor="middle">?</SvgText>;
  }
  if (mood === 'sleepy') {
    return (
      <>
        <SvgText x={160 - x - 6} y={y + 8} fontSize={14} fontWeight="800" fill="#5D727B">z</SvgText>
        <SvgText x={160 - x + 4} y={y - 4} fontSize={18} fontWeight="800" fill="#5D727B">z</SvgText>
      </>
    );
  }
  return null;
}
function Arms({ face, left, right, color, up, wave, waving }: {
  face: Face; left: [number, number]; right: [number, number]; color: string; up: number; wave?: Animated.Value; waving?: boolean;
}) {
  const [lx, ly] = left;
  const [rx, ry] = right;
  const s = { stroke: color, strokeWidth: 6, strokeLinecap: 'round' as const };
  if (face === 'happy' || (waving && face !== 'worried')) {
    return (
      <>
        <Path d={`M${lx} ${ly} L${lx - 15} ${ly + 14}`} {...s} />
        <AnimatedG rotation={wave ?? 0} originX={rx} originY={ry}>
          <Path d={`M${rx} ${ry} L${rx + 16} ${ry - up}`} {...s} />
        </AnimatedG>
      </>
    );
  }
  if (face === 'worried') {
    return (
      <>
        <Path d={`M${lx} ${ly} L${lx - 14} ${ly - 12}`} {...s} />
        <Path d={`M${rx} ${ry} L${rx + 14} ${ry - 12}`} {...s} />
      </>
    );
  }
  return (
    <>
      <Path d={`M${lx} ${ly} L${lx - 9} ${ly + 19}`} {...s} />
      <Path d={`M${rx} ${ry} L${rx + 9} ${ry + 19}`} {...s} />
    </>
  );
}

function Legs({ xl, xr, y0, color }: { xl: number; xr: number; y0: number; color: string }) {
  const s = { stroke: color, strokeWidth: 6, strokeLinecap: 'round' as const };
  return (
    <>
      <Path d={`M${xl} ${y0} L${xl - 2} 164`} {...s} />
      <Path d={`M${xr} ${y0} L${xr + 2} 164`} {...s} />
      <Ellipse cx={xl - 6} cy={167} rx={9} ry={5} fill={color} />
      <Ellipse cx={xr + 6} cy={167} rx={9} ry={5} fill={color} />
    </>
  );
}

export interface FigureProps {
  kind: MascotKind;
  mood: MascotMood;
  blink: boolean;
  wave?: Animated.Value;
  sweat?: Animated.Value;
  /** Valor chiquito en la pantalla del glucómetro (ej. "112"). */
  value?: string;
  /** Hacia dónde mira (-3 izquierda … 3 derecha). */
  look?: number;
  /** Saluda con el brazo aunque no esté contenta (animación de "hola"). */
  waving?: boolean;
}

/** Devuelve el contenido del <Svg> (sin la sombra del piso). */
export function MascotFigure({ kind, mood, blink, wave, sweat, value, look = 0, waving }: FigureProps): ReactNode {
  const face = FACE[mood];
  if (kind === 'pluma') {
    const dark = '#075063';
    return (
      <>
        <Legs xl={70} xr={90} y0={150} color={dark} />
        <Rect x={58} y={10} width={44} height={36} rx={12} fill="#0A5E73" />
        <Rect x={99} y={16} width={7} height={30} rx={3.5} fill="#06485A" />
        <Rect x={54} y={40} width={52} height={112} rx={18} fill="#0B8AA8" />
        <Rect x={60} y={48} width={6} height={92} rx={3} fill="#FFFFFF" opacity={0.25} />
        <Rect x={64} y={110} width={32} height={18} rx={5} fill="#E0F1F5" />
        <SvgText x={80} y={123} textAnchor="middle" fontSize={10} fontWeight="700" fill={dark}>
          {mood === 'worried' ? '0 U' : '– U'}
        </SvgText>
        <Rect x={62} y={136} width={36} height={12} rx={4} fill={dark} />
        <Path d="M68 138 v8 M74 138 v8 M80 138 v8 M86 138 v8 M92 138 v8" stroke="#0B8AA8" strokeWidth={2} />
        <Arms face={face} left={[56, 96]} right={[104, 92]} color={dark} up={22} wave={wave} waving={waving} />
        <Eyes c1={70} c2={90} cy={70} face={face} blink={blink} look={look} />
        <Cheeks a={62} b={98} y={84} face={face} />
        <Mouth cx={80} cy={84} face={face} />
        <Extras mood={mood} x={36} y={52} sweat={sweat} />
      </>
    );
  }
  if (kind === 'medi') {
    const dark = '#4E3699';
    return (
      <>
        <Legs xl={66} xr={94} y0={152} color={dark} />
        <Rect x={72} y={12} width={16} height={34} rx={3} fill="#F4F0FF" />
        <Circle cx={80} cy={19} r={3.5} fill="#E5484D" />
        <Rect x={38} y={40} width={84} height={116} rx={24} fill="#7C5CD6" />
        <Rect x={48} y={52} width={64} height={54} rx={12} fill="#DFF5E8" />
        {value ? (
          <SvgText x={106} y={62} textAnchor="end" fontSize={8} fontWeight="700" fill={LCD_INK}>{value}</SvgText>
        ) : null}
        <Circle cx={66} cy={126} r={8} fill="#5B3FB8" />
        <Circle cx={94} cy={126} r={8} fill="#5B3FB8" />
        <Arms face={face} left={[40, 104]} right={[120, 100]} color={dark} up={22} wave={wave} waving={waving} />
        <Eyes c1={68} c2={92} cy={78} face={face} lcd blink={blink} look={look} />
        <Mouth cx={80} cy={90} face={face} lcd />
        <Extras mood={mood} x={26} y={50} sweat={sweat} />
      </>
    );
  }
  const dark = '#B8323A';
  return (
    <>
      <Legs xl={68} xr={92} y0={148} color={dark} />
      <Path d="M80 12 C70 34 34 72 34 108 A46 46 0 0 0 126 108 C126 72 90 34 80 12Z" fill="#E5484D" />
      <Ellipse cx={56} cy={86} rx={6} ry={13} fill="#FFFFFF" opacity={0.35} rotation={20} originX={56} originY={86} />
      <Arms face={face} left={[37, 116]} right={[123, 112]} color={dark} up={20} wave={wave} waving={waving} />
      <Eyes c1={66} c2={94} cy={104} face={face} blink={blink} look={look} />
      <Cheeks a={55} b={105} y={118} face={face} />
      <Mouth cx={80} cy={118} face={face} />
      <Extras mood={mood} x={30} y={70} sweat={sweat} />
    </>
  );
}
