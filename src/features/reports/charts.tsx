import { View } from 'react-native';
import { bucketLabel, formatGlucose, type Bucket, type GlucoseUnit, type StatsLimits } from '../../domain';
import { T } from '../../ui/components';
import { glucoseColor, usePalette } from '../../ui/theme';

const CHART_H = 170;

/**
 * Gráfico de glucemia por día (o por mes): la línea vertical va del mínimo al máximo
 * y el punto es el promedio. La franja verde es tu rango objetivo.
 */
export function GlucoseRangeChart({ buckets, limits, unit }: { buckets: Bucket[]; limits: StatsLimits; unit: GlucoseUnit }) {
  const p = usePalette();
  const maxV = Math.max(...buckets.map((b) => b.max ?? 0), limits.high + 40);
  const top = Math.min(450, Math.ceil(Math.max(250, maxV) / 50) * 50);
  const bottom = 40;
  const y = (v: number) => {
    const c = Math.max(bottom, Math.min(top, v));
    return ((c - bottom) / (top - bottom)) * CHART_H;
  };
  // En el mes mostramos solo algunas fechas para que no se encimen.
  const every = buckets.length > 12 ? 5 : 1;
  const color = (v: number) => glucoseColor(p, v, limits.hypo, limits.hyper, limits.low, limits.high);

  return (
    <View accessible accessibilityLabel="Gráfico de glucemia: promedio, mínimo y máximo de cada período">
      <View style={{ height: CHART_H, flexDirection: 'row' }}>
        <View
          style={{
            position: 'absolute', left: 0, right: 0, bottom: y(limits.low), height: y(limits.high) - y(limits.low),
            backgroundColor: p.ok, opacity: 0.12, borderRadius: 4,
          }}
        />
        {[limits.low, limits.high].map((v) => (
          <View key={v} style={{ position: 'absolute', right: 0, bottom: y(v) - 8 }}>
            <T size={11} muted>{formatGlucose(v, unit)}</T>
          </View>
        ))}
        {buckets.map((b) => (
          <View key={b.key} style={{ flex: 1, alignItems: 'center' }}>
            {b.mean !== null && b.min !== null && b.max !== null ? (
              <>
                <View
                  style={{
                    position: 'absolute', bottom: y(b.min), height: Math.max(2, y(b.max) - y(b.min)),
                    width: 3, borderRadius: 2, backgroundColor: p.muted, opacity: 0.6,
                  }}
                />
                <View
                  style={{
                    position: 'absolute', bottom: y(b.mean) - 5, width: 10, height: 10, borderRadius: 5,
                    backgroundColor: color(b.mean),
                  }}
                />
              </>
            ) : null}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        {buckets.map((b, i) => (
          <View key={b.key} style={{ flex: 1, alignItems: 'center' }}>
            {i % every === 0 ? <T size={11} muted>{bucketLabel(b.key)}</T> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Barra apilada: % de mediciones debajo, dentro y arriba del rango. */
export function RangeBar({ low, inRange, high }: { low: number; inRange: number; high: number }) {
  const p = usePalette();
  const parts = [
    { v: low, c: p.danger },
    { v: inRange, c: p.ok },
    { v: high, c: p.warning },
  ].filter((x) => x.v > 0);
  return (
    <View
      accessible
      accessibilityLabel={`${inRange}% en rango, ${low}% abajo, ${high}% arriba`}
      style={{ flexDirection: 'row', height: 22, borderRadius: 11, overflow: 'hidden', backgroundColor: p.border }}
    >
      {parts.map((x, i) => (
        <View key={i} style={{ flex: x.v, backgroundColor: x.c }} />
      ))}
    </View>
  );
}
