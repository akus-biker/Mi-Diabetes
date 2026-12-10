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
 * Travesuras que hace sola cada tanto (o al tocarla), sin importar la glucemia:
 * saltito doble, vuelta entera, bailecito, se aplasta como un flan, mira para los costados o saluda.
 */
export type MascotAction = 'hop' | 'spin' | 'dance' | 'squish' | 'look' | 'hello' | 'flip';
const IDLE_ACTIONS: MascotAction[] = ['hop', 'look', 'dance', 'hello', 'squish', 'look', 'spin', 'hop', 'flip'];
const TAP_ACTIONS: MascotAction[] = ['hop', 'spin', 'squish', 'dance', 'flip', 'hello'];
const DURATION: Record<MascotAction, number> = {
  hop: 700, spin: 750, dance: 1100, squish: 600, look: 1600, hello: 1500, flip: 900,
};

function randomOf<T>(list: readonly T[], avoid?: T): T {
  const options = list.filter((x) => x !== avoid);
  return options[Math.floor(Math.random() * options.length)];
}

/**
 * La mascota animada: además de moverse según el ánimo (rebota contenta, se balancea cansada,
 * tiembla preocupada), parpadea y cada algunos segundos hace una travesura por su cuenta.
 * Cada vez que cambia `bump` (por ejemplo, al tocarla) reacciona con una travesura al azar.
 * Con "Quitar animaciones" (accesibilidad) queda quieta.
 */
export function Mascot({
  kind, mood, size = 120, value, bump = 0, idle = true, style,
}: {
  kind: MascotKind; mood: MascotMood; size?: number; value?: string; bump?: number;
  /** Travesuras solas cada tanto (true por defecto). */
  idle?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const loop = useRef(new Animated.Value(0)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const sweat = useRef(new Animated.Value(0)).current;
  const act = useRef(new Animated.Value(0)).current;
  const [action, setAction] = useState<MascotAction | null>(null);
  const [blink, setBlink] = useState(false);
  const [look, setLook] = useState(0);
  const busy = useRef(false);
  const lastAction = useRef<MascotAction | undefined>(undefined);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const later = (ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  };

  /** Hace una travesura (si no está haciendo otra). */
  const perform = (a: MascotAction) => {
    if (motionReduced() || busy.current) return;
    busy.current = true;
    lastAction.current = a;
    setAction(a);
    if (a === 'look') {
      setLook(-3);
      later(500, () => setLook(3));
      later(1100, () => setLook(0));
    }
    act.setValue(0);
    Animated.timing(act, {
      toValue: 1, duration: DURATION[a], easing: a === 'spin' || a === 'flip' ? Easing.inOut(Easing.cubic) : Easing.linear,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return;
      busy.current = false;
      setAction(null);
      act.setValue(0);
    });
  };

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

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

  // Brazo que saluda y gotita de sudor (son dibujos SVG: no usan el motor nativo).
  const waving = action === 'hello';
  useEffect(() => {
    if (motionReduced()) return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: -28, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      Animated.timing(wave, { toValue: 0, duration: 300, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
    ]));
    const b = Animated.loop(Animated.timing(sweat, { toValue: 1, duration: 2000, easing: Easing.in(Easing.quad), useNativeDriver: false }));
    if (mood === 'happy' || mood === 'proud' || waving) a.start();
    if (mood === 'tired') b.start();
    return () => { a.stop(); b.stop(); wave.setValue(0); sweat.setValue(0); };
  }, [mood, waving, wave, sweat]);

  // Parpadeo cada tanto (a veces doble).
  useEffect(() => {
    if (motionReduced()) return;
    let t: ReturnType<typeof setTimeout>;
    const cycle = () => {
      t = setTimeout(() => {
        setBlink(true);
        t = setTimeout(() => {
          setBlink(false);
          if (Math.random() < 0.25) {
            t = setTimeout(() => {
              setBlink(true);
              t = setTimeout(() => { setBlink(false); cycle(); }, 120);
            }, 160);
          } else cycle();
        }, 130);
      }, 2200 + Math.random() * 2800);
    };
    cycle();
    return () => clearTimeout(t);
  }, []);

  // Travesuras solas, cada 5 a 10 segundos. Dormida no hace nada (salvo que la toques).
  useEffect(() => {
    if (!idle || mood === 'sleepy' || motionReduced()) return;
    let t: ReturnType<typeof setTimeout>;
    const next = () => {
      t = setTimeout(() => {
        // Preocupada: solo mira para los costados (no es momento de bailar).
        perform(mood === 'worried' ? 'look' : randomOf(IDLE_ACTIONS, lastAction.current));
        next();
      }, 5000 + Math.random() * 5000);
    };
    // La primera, al ratito de aparecer, para que se note que está viva.
    t = setTimeout(() => { perform(mood === 'worried' ? 'look' : 'hello'); next(); }, 1200 + Math.random() * 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idle, mood]);

  // Al tocarla: una travesura al azar.
  useEffect(() => {
    if (bump > 0) {
      busy.current = false;
      act.stopAnimation();
      perform(randomOf(TAP_ACTIONS, lastAction.current));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump]);

  const k = size / 160;
  const moodTransform =
    mood === 'worried'
      ? [{ translateX: loop.interpolate({ inputRange: [0, 0.25, 0.75, 1], outputRange: [0, -2.5 * k * 1.6, 2.5 * k * 1.6, 0] }) }]
      : mood === 'tired' || mood === 'sleepy'
        ? [{ rotate: loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-3deg', '3deg', '-3deg'] }) }]
        : [
            { translateY: loop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, mood === 'proud' ? -16 * k : -9 * k, 0] }) },
            { scaleY: loop.interpolate({ inputRange: [0, 0.5, 0.9, 1], outputRange: [0.97, 1.03, 0.98, 0.97] }) },
          ];

  const actionTransform = (() => {
    switch (action) {
      case 'hop':
        return [{ translateY: act.interpolate({ inputRange: [0, 0.25, 0.5, 0.7, 0.85, 1], outputRange: [0, -26 * k, 0, -12 * k, 0, 0] }) }];
      case 'spin':
        return [
          { translateY: act.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -14 * k, 0] }) },
          { rotate: act.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
        ];
      case 'flip':
        // Da vuelta como una moneda (de frente → de perfil → de frente).
        return [
          { translateY: act.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -20 * k, 0] }) },
          { scaleX: act.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 0.05, -1, 0.05, 1] }) },
        ];
      case 'dance':
        return [
          { rotate: act.interpolate({ inputRange: [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1], outputRange: ['0deg', '-12deg', '12deg', '-12deg', '12deg', '-8deg', '6deg', '0deg'] }) },
          { translateX: act.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: [0, -4 * k, 4 * k, 0] }) },
        ];
      case 'squish':
        return [
          { scaleX: act.interpolate({ inputRange: [0, 0.3, 0.6, 0.8, 1], outputRange: [1, 1.22, 0.9, 1.05, 1] }) },
          { scaleY: act.interpolate({ inputRange: [0, 0.3, 0.6, 0.8, 1], outputRange: [1, 0.78, 1.12, 0.96, 1] }) },
        ];
      default:
        return [];
    }
  })();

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
      <Animated.View style={{ width: size, height: size * 1.125, transform: [...moodTransform, ...actionTransform] }}>
        <Svg width={size} height={size * 1.125} viewBox="0 0 160 180">
          <MascotFigure kind={kind} mood={mood} blink={blink} wave={wave} sweat={sweat} value={value} look={look} waving={waving} />
        </Svg>
      </Animated.View>
    </View>
  );
}
