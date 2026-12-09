import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Pressable,
  type PressableProps, type StyleProp, type ViewStyle,
} from 'react-native';

/**
 * Animaciones de la app, todas con el Animated de React Native (sin librerías extra).
 * Si el teléfono tiene activado "Quitar animaciones" (accesibilidad), se muestran las cosas quietas.
 */

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { reduceMotion = v; }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { reduceMotion = v; });

export function motionReduced(): boolean {
  return reduceMotion;
}

/** Vibración cortita al tocar algo importante. Nunca falla. */
export function tap(kind: 'light' | 'medium' | 'success' | 'warning' = 'light') {
  try {
    if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else if (kind === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  } catch {
    // Sin vibrador o en la web: no pasa nada.
  }
}

/**
 * Un Pressable que se achica un poquito al apretarlo y vuelve con un rebote suave.
 * `style` va en la caja animada (fondo, borde); `outerStyle` en la zona tocable (p. ej. flex: 1 dentro de una fila).
 */
export function PressScale({
  children, style, outerStyle, scaleTo = 0.96, haptic, onPress, disabled, ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode; style?: StyleProp<ViewStyle>; outerStyle?: StyleProp<ViewStyle>; scaleTo?: number; haptic?: 'light' | 'medium';
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => {
    if (reduceMotion) return;
    Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: v === 1 ? 8 : 0 }).start();
  };
  return (
    <Pressable
      {...rest}
      style={outerStyle}
      disabled={disabled}
      onPressIn={(e) => { to(scaleTo); rest.onPressIn?.(e); }}
      onPressOut={(e) => { to(1); rest.onPressOut?.(e); }}
      onPress={(e) => {
        if (haptic) tap(haptic);
        onPress?.(e);
      }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Aparece subiendo y haciéndose visible. `index` escalona varias cosas una detrás de otra. */
export function FadeIn({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(v, {
      toValue: 1, duration: 420, delay: Math.min(index, 12) * 55,
      easing: Easing.out(Easing.cubic), useNativeDriver: true,
    }).start();
  }, [v, index]);
  return (
    <Animated.View
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

/** Número que "cuenta" hasta su valor cuando cambia (de 0 la primera vez). */
export function useCountUp(target: number | null, duration = 900): number | null {
  const [shown, setShown] = useState<number | null>(target === null ? null : reduceMotion ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (target === null) { setShown(null); return; }
    if (reduceMotion) { setShown(target); from.current = target; return; }
    const start = from.current;
    const t0 = Date.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / duration);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(start + (target - start) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return shown;
}

/** Valor animado de 0 a 1 al montar (para dibujar anillos, curvas o barras). */
export function useAppear(duration = 1100, delay = 150): Animated.Value {
  const v = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [v, duration, delay]);
  return v;
}
