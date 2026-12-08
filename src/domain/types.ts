/**
 * Tipos de la lógica médica. Unidades internas SIEMPRE:
 * glucemia en mg/dL, carbohidratos en gramos, insulina en unidades (U),
 * tiempos en milisegundos (epoch UTC) o minutos.
 */

export type SegmentLabel =
  | 'desayuno'
  | 'almuerzo'
  | 'merienda'
  | 'cena'
  | 'noche'
  | 'colacion';

export const TIMED_SEGMENTS: SegmentLabel[] = ['desayuno', 'almuerzo', 'merienda', 'cena', 'noche'];
export const ALL_SEGMENTS: SegmentLabel[] = [...TIMED_SEGMENTS, 'colacion'];

export interface TherapySegment {
  label: SegmentLabel;
  /** Minuto del día (0–1439) en que arranca la franja. null para colación (sin horario). */
  startMinute: number | null;
  /** Gramos de carbohidratos que cubre 1 U. */
  icrGPerU: number;
  /** mg/dL que baja 1 U. */
  isfMgdlPerU: number;
}

export type IobModel = 'linear' | 'exponential';

export interface IobParams {
  model: IobModel;
  /** Duración de la insulina activa, en minutos. */
  durationMin: number;
  /** Pico de acción (solo modelo exponencial), en minutos. */
  peakMin: number;
}

export interface TherapyProfile {
  targetMgdl: number;
  rangeLowMgdl: number;
  rangeHighMgdl: number;
  insulinDurationMin: number;
  iobModel: IobModel;
  iobPeakMin: number;
  rapidInsulinName: string;
  basalInsulinName: string;
  /** Incremento de la lapicera: 0.5 o 1. */
  penIncrementU: number;
  /** Tope de seguridad de un bolo. */
  maxBolusU: number;
  segments: TherapySegment[];
}

export type InsulinKind = 'rapid' | 'basal';

export interface DoseForIob {
  /** Momento de aplicación (ms epoch). */
  ts: number;
  units: number;
  kind: InsulinKind;
  deleted?: boolean;
}

export type GlucoseContext =
  | 'fasting'
  | 'before_meal'
  | 'after_meal'
  | 'bedtime'
  | 'night'
  | 'other';
