import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Ellipse } from 'react-native-svg';
import { MASCOT_NAMES, type MascotKind, type MascotMood } from '../../domain';
import { motionReduced } from '../../ui/motion';
import { MascotFigure } from './MascotFigure';

const MOOD_LABEL: Record<MascotMood, string> = {
  happy: 'contenta', proud: 'festejando', tired: 'cansada', worried: 'preocupada', waiting: 'esperando', sleepy: 'durmiendo',
};

/**
 * La mascota animada: rebota contenta, se balancea cansada, tiembla preocupada,
 * salta cuando festeja, parpadea y saluda con el brazo. Con "Quitar animaciones" queda quieta.
 * `bump` cambia cuando querés que dé un saltito (por ejemplo, al tocarla).
 */
export function Mascot({
  kind, mood, size = 120, value, bump = 0, style,
}: { kind: MascotKind; mood: MascotMood; size?: number; value?: string; bump?: number; style?: StyleProp<ViewStyle> }) {
  const loop = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const sweat = useRef(new Animated.Value(0)).current;
  const jump = useRef(new Animated.Value(0)).current;
  const [blink, setBlink] = useState(false);

  // Movimiento de todo el cuerpo según el ánimo.
  useEffect(() => {
    loop.setValue(0);
    if (motionReduced()) return;
    const duration = mood === 'worried' ? 450 : mood === 'tired' || mood === 'sleepy' ? 3200 : mood === 'proud' ? 900 : 1800;
    const anim = Animated.loop(
      Animated.timing(loop, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }),
    );
    anim.start();
    return () => anim.stop();
  }, [mood, loop]);

  // Brazo que saluda y gotita de sudor (no se pueden animar con el motor nativo: son dibujos SVG).
  useEffect(() => {
    if (motionReduced()) return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: -28, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.timing(wave, { toValue: 0, duration: 450, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]));
    const b = Animated.loop(Animated.timing(sweat, { toValue: 1, duration: 2000, easing: Easing.in(Easing.quad), useNativeDriver: false }));
    if (mood === 'happy' || mood === 'proud') a.start();
    if (mood === 'tired') b.start();
    return () => { a.stop(); b.stop(); wave.setValue(0); sweat.setValue(0); };
  }, [mood, wave, sweat]);

  // Parpadeo cada tanto.
  useEffect(() => {
    if (motionReduced()) return;
    let t: ReturnType<typeof setTimeout>;
    const cycle = () => {
      t = setTimeout(() => {
        setBlink(true);
        t = setTimeout(() => { setBlink(false); cycle(); }, 140);
      }, 2500 + Math.random() * 2500);
    };
    cycle();
    return () => clearTimeout(t);
  }, []);

  // Saltito al tocarla o al cambiar de ánimo.
  useEffect(() => {
    if (motionReduced()) return;
    jump.setValue(0);
    Animated.sequence([
      Animated.timing(jump, { toValue: 1, duration: 180, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(jump, { toValue: 0, speed: 14, bounciness: 14, useNativeDriver: true }),
    ]).start();
  }, [bump, mood, jump]);

  const k = size / 160;
  const transform =
    mood === 'worried'
      ? [{ translateX: loop.interpolate({ inputRange: [0, 0.25, 0.75, 1], outputRange: [0, -2.5, 2.5, 0] }) }]
      : mood === 'tired' || mood === 'sleepy'
        ? [{ rotate: loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-3deg', '3deg', '-3deg'] }) }]
        : [
            { translateY: loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, mood === 'proud' ? -16 * k : -9 * k, 0] }) },
            { scaleY: loop.interpolate({ inputRange: [0, 0.5, 0.9, 1], outputRange: [0.97, 1.03, 0.98, 0.97] }) },
          ];

  return (
    <View
      style={[{ width: size, height: size * 1.125 }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${MASCOT_NAMES[kind]}, ${MOOD_LABEL[mood]}`}
    >
      <Svg width={size} height={size * 1.125} viewBox="0 0 160 180" style={{ position: 'absolute' }}>
        <Ellipse cx={80} cy={172} rx={34} ry={5} fill="#0B3A4A" opacity={0.1} />
      </Svg>
      <Animated.View
        style={{
          width: size, height: size * 1.125,
          transform: [
            { translateY: jump.interpolate({ inputRange: [0, 1], outputRange: [0, -18 * k] }) },
            ...transform,
          ],
        }}
      >
        <Svg width={size} height={size * 1.125} viewBox="0 0 160 180">
          <MascotFigure kind={kind} mood={mood} blink={blink} wave={wave} sweat={sweat} value={value} />
        </Svg>
      </Animated.View>
    </View>
  );
}
