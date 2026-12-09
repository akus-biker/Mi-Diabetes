/**
 * Arma la curva de glucemia del día para la tarjeta principal del inicio.
 * Devuelve el trazo (formato "d" de SVG), su largo (para animarlo dibujándose),
 * el punto final y la franja del rango objetivo, todo en píxeles.
 */
export interface SparkPoint { ts: number; mgdl: number }
export interface Sparkline {
  d: string;
  length: number;
  last: { x: number; y: number };
  band: { y: number; height: number };
}

export function buildSparkline(
  points: SparkPoint[], width: number, height: number, rangeLow: number, rangeHigh: number, pad = 6,
): Sparkline | null {
  if (points.length < 2 || width <= 0 || height <= 0) return null;
  const sorted = [...points].sort((a, b) => a.ts - b.ts);
  const t0 = sorted[0].ts;
  const t1 = sorted[sorted.length - 1].ts;
  const values = sorted.map((p) => p.mgdl);
  // La escala siempre incluye el rango objetivo, así la franja se ve aunque todo esté en rango.
  const lo = Math.min(...values, rangeLow) - 10;
  const hi = Math.max(...values, rangeHigh) + 10;
  const x = (ts: number) => (t1 === t0 ? width / 2 : pad + ((ts - t0) / (t1 - t0)) * (width - pad * 2));
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2);
  const xy = sorted.map((p) => ({ x: x(p.ts), y: y(p.mgdl) }));
  let length = 0;
  for (let i = 1; i < xy.length; i++) length += Math.hypot(xy[i].x - xy[i - 1].x, xy[i].y - xy[i - 1].y);
  const d = 'M' + xy.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L');
  const bandTop = y(rangeHigh);
  return { d, length, last: xy[xy.length - 1], band: { y: bandTop, height: y(rangeLow) - bandTop } };
}
