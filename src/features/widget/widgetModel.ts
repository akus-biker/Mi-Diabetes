import { formatGlucose, glucoseUnitLabel, type GlucoseUnit } from '../../domain';
import { formatTime, timeAgo } from '../../i18n/es';

/** Lo que muestra el widget de la pantalla de inicio. Sin dependencias de Android: se testea solo. */
export interface WidgetModel {
  kind: 'reading' | 'empty' | 'setup';
  /** "128" o "7,1". Vacío si no hay medición. */
  value: string;
  unit: string;
  /** "hace 2 h · 14:32" */
  when: string;
  status: 'hypo' | 'high' | 'ok' | 'none';
  /** La medición tiene más de 6 horas: se muestra apagada. */
  stale: boolean;
}

export interface WidgetInput {
  reading: { ts: number; valueMgdl: number } | null;
  unit: GlucoseUnit;
  hypoThreshold: number;
  hyperThreshold: number;
  rangeLowMgdl: number;
  rangeHighMgdl: number;
}

export const STALE_MS = 6 * 60 * 60_000;

/** Para cuando todavía no se puede leer la base (app nunca abierta, error). */
export const SETUP_MODEL: WidgetModel = {
  kind: 'setup', value: '', unit: '', when: 'Abrí la app para empezar', status: 'none', stale: false,
};

export function buildWidgetModel(input: WidgetInput, now = Date.now()): WidgetModel {
  const unit = glucoseUnitLabel(input.unit);
  const r = input.reading;
  if (!r) {
    return { kind: 'empty', value: '', unit, when: 'Todavía no cargaste ninguna', status: 'none', stale: false };
  }
  const mgdl = r.valueMgdl;
  // Mismo criterio de colores que la pantalla principal.
  const status: WidgetModel['status'] =
    mgdl < input.hypoThreshold ? 'hypo'
      : mgdl > input.hyperThreshold || mgdl < input.rangeLowMgdl || mgdl > input.rangeHighMgdl ? 'high'
        : 'ok';
  const ago = timeAgo(r.ts, now);
  const sameDay = new Date(r.ts).toDateString() === new Date(now).toDateString();
  const d = new Date(r.ts);
  const clock = sameDay ? formatTime(r.ts) : `${d.getDate()}/${d.getMonth() + 1} ${formatTime(r.ts)}`;
  return {
    kind: 'reading',
    value: formatGlucose(mgdl, input.unit),
    unit,
    when: `${ago} · ${clock}`,
    status,
    stale: now - r.ts > STALE_MS,
  };
}
