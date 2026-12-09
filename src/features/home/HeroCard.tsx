import { useMemo, useState } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { formatGlucose, formatNumber, glucoseUnitLabel, type GlucoseUnit } from '../../domain';
import type { GlucoseReading } from '../../data/repositories/glucose';
import { CONTEXT_LABELS, timeAgo } from '../../i18n/es';
import { T } from '../../ui/components';
import { useAppear, useCountUp } from '../../ui/motion';
import { cardShadow, glucoseStatusLabel, usePalette } from '../../ui/theme';
import { buildSparkline } from './sparkline';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const SPARK_H = 64;

/**
 * Tarjeta principal del inicio (estética Suave): degradé azul petróleo, la última glucemia
 * contando hasta su valor, el estado en una píldora, la curva del día que se dibuja sola
 * y la insulina activa.
 */
export function HeroCard({
  last, today, iob, unit, hypo, hyper, low, high,
}: {
  last: GlucoseReading | null; today: GlucoseReading[]; iob: number | null; unit: GlucoseUnit;
  hypo: number; hyper: number; low: number; high: number;
}) {
  const p = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [sparkW, setSparkW] = useState(0);
  const shown = useCountUp(last ? last.valueMgdl : null);
  const draw = useAppear(1400, 350);
  const spark = useMemo(
    () => buildSparkline(today.map((g) => ({ ts: g.ts, mgdl: g.valueMgdl })), sparkW, SPARK_H, low, high),
    [today, sparkW, low, high],
  );
  const status = last ? glucoseStatusLabel(last.valueMgdl, hypo, hyper, low, high) : null;
  const statusDot = last
    ? last.valueMgdl < hypo ? p.danger : status === 'En rango' ? '#7CF0A9' : '#FFD27A'
    : p.headerMuted;

  return (
    <View
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[{ borderRadius: 28, overflow: 'hidden', padding: 20, gap: 4 }, cardShadow(p, true)]}
    >
      {/* Fondo: degradé + un círculo claro de adorno arriba a la derecha. */}
      <Svg width={size.w} height={size.h} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <LinearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={p.heroFrom} />
            <Stop offset="1" stopColor={p.heroTo} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={size.w} height={size.h} fill="url(#hero)" />
        <Circle cx={size.w - 20} cy={10} r={90} fill="#FFFFFF" opacity={0.07} />
      </Svg>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <View style={{ flexShrink: 1 }}>
          <T size={14} color={p.headerMuted}>{last ? `Última glucemia · ${timeAgo(last.ts)}` : 'Última glucemia'}</T>
        </View>
        {status ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusDot }} />
            <T size={13} bold color={p.headerText}>{status}</T>
          </View>
        ) : null}
      </View>

      {last ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <T size={60} bold color={p.headerText}>{formatGlucose(shown ?? last.valueMgdl, unit)}</T>
          <View style={{ marginBottom: 12 }}><T color={p.headerMuted}>{glucoseUnitLabel(unit)}</T></View>
        </View>
      ) : (
        <View style={{ paddingVertical: 14 }}><T size={18} color={p.headerText}>Todavía no cargaste ninguna</T></View>
      )}
      {last ? <T size={14} color={p.headerMuted}>{CONTEXT_LABELS[last.context]}</T> : null}

      {/* Curva del día: la franja clara es tu rango objetivo. */}
      <View onLayout={(e) => setSparkW(e.nativeEvent.layout.width)} style={{ height: spark ? SPARK_H : 0, marginTop: spark ? 10 : 0 }}>
        {spark ? (
          <Svg width={sparkW} height={SPARK_H} accessibilityLabel="Curva de glucemia de hoy">
            <Rect x={0} y={spark.band.y} width={sparkW} height={spark.band.height} rx={6} fill="#FFFFFF" opacity={0.12} />
            <AnimatedPath
              d={spark.d}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={[spark.length, spark.length]}
              strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [spark.length, 0] })}
            />
            <Circle cx={spark.last.x} cy={spark.last.y} r={5} fill="#FFFFFF" />
          </Svg>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 }}>
        <T size={13} color={p.headerMuted}>{spark ? 'Hoy' : today.length === 1 ? '1 medición hoy' : ' '}</T>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
          <T size={13} color={p.headerMuted}>Insulina activa</T>
          <T size={17} bold color={p.headerText}>{iob === null ? '–' : `${formatNumber(iob, 1)} U`}</T>
        </View>
      </View>
    </View>
  );
}
