import { roundToIncrement } from './rounding';

export interface BolusInput {
  /** Carbohidratos de la comida, en gramos (0 si solo querés corregir). */
  carbsG: number;
  /** Glucemia actual en mg/dL, o null si no se midió. */
  glucoseMgdl: number | null;
  /** Insulina activa en U. */
  iobU: number;
  icrGPerU: number;
  isfMgdlPerU: number;
  targetMgdl: number;
  penIncrementU: number;
  maxBolusU: number;
  /** Umbral de hipoglucemia (por defecto 70). */
  hypoThresholdMgdl: number;
}

export type BolusStatus =
  /** Se puede confirmar. */
  | 'ok'
  /** Glucemia en hipo: no se sugiere bolo hasta una nueva medición. */
  | 'blocked_hypo'
  /** El bolo redondeado supera el tope: no se puede confirmar. */
  | 'blocked_max';

export type BolusWarningCode =
  | 'hypo'
  | 'no_glucose'
  | 'iob_covers_correction'
  | 'iob_reduced_correction'
  | 'negative_correction_ignored_iob'
  | 'below_target_reduced'
  | 'negative_correction_capped'
  | 'exceeds_max';

export interface BolusWarning {
  code: BolusWarningCode;
  message: string;
}

export interface BolusResult {
  status: BolusStatus;
  canConfirm: boolean;
  mealBolusU: number;
  /** Corrección "cruda": (glucemia − objetivo) / FSI. Puede ser negativa. */
  correctionRawU: number;
  /** Corrección que realmente se usó, después de la IOB y los límites. */
  correctionAppliedU: number;
  iobUsedU: number;
  totalRawU: number;
  totalRoundedU: number;
  exceededMax: boolean;
  warnings: BolusWarning[];
}

export class InvalidBolusInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidBolusInputError';
  }
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (x: number) => r2(x).toString().replace('.', ',');

function assertInputs(i: BolusInput) {
  const finite = (x: number) => typeof x === 'number' && Number.isFinite(x);
  if (!finite(i.carbsG) || i.carbsG < 0) throw new InvalidBolusInputError('Los carbohidratos no pueden ser negativos');
  if (!finite(i.icrGPerU) || i.icrGPerU <= 0) throw new InvalidBolusInputError('El ratio (ICR) debe ser mayor a 0');
  if (!finite(i.isfMgdlPerU) || i.isfMgdlPerU <= 0) throw new InvalidBolusInputError('La sensibilidad (FSI) debe ser mayor a 0');
  if (!finite(i.targetMgdl) || i.targetMgdl <= 0) throw new InvalidBolusInputError('El objetivo debe ser mayor a 0');
  if (!finite(i.iobU) || i.iobU < 0) throw new InvalidBolusInputError('La insulina activa no puede ser negativa');
  if (!finite(i.penIncrementU) || i.penIncrementU <= 0) throw new InvalidBolusInputError('El incremento de la lapicera debe ser mayor a 0');
  if (!finite(i.maxBolusU) || i.maxBolusU <= 0) throw new InvalidBolusInputError('La dosis máxima debe ser mayor a 0');
  if (i.glucoseMgdl !== null && (!finite(i.glucoseMgdl) || i.glucoseMgdl <= 0)) {
    throw new InvalidBolusInputError('Glucemia inválida');
  }
}

/**
 * Calculadora de bolo. SUGIERE, no decide: el resultado siempre se muestra con su
 * desglose y requiere confirmación manual.
 *
 * Reglas (docs/arquitectura.md §3.1):
 * 1. Bolo comida = carbos / ICR.
 * 2. Corrección positiva: la IOB descuenta SOLO la corrección (nunca baja de 0).
 * 3. Corrección negativa: con IOB > 0 se ignora; sin IOB se resta, pero nunca más que el bolo de comida.
 * 4. Total = comida + corrección aplicada (mínimo 0).
 * 5. Redondeo al más cercano según la lapicera.
 * 6. El tope se controla DESPUÉS de redondear: si lo supera, se bloquea.
 * 7. Glucemia bajo el umbral de hipo: no se sugiere bolo.
 */
export function calculateBolus(input: BolusInput): BolusResult {
  assertInputs(input);
  const warnings: BolusWarning[] = [];
  const iob = input.iobU;

  if (input.glucoseMgdl !== null && input.glucoseMgdl < input.hypoThresholdMgdl) {
    return {
      status: 'blocked_hypo',
      canConfirm: false,
      mealBolusU: 0,
      correctionRawU: 0,
      correctionAppliedU: 0,
      iobUsedU: 0,
      totalRawU: 0,
      totalRoundedU: 0,
      exceededMax: false,
      warnings: [
        {
          code: 'hypo',
          message: `Glucemia menor a ${input.hypoThresholdMgdl}: no se sugiere bolo. Tratá la hipo y volvé a medir.`,
        },
      ],
    };
  }

  const meal = input.carbsG / input.icrGPerU;

  let correctionRaw = 0;
  let correctionApplied = 0;
  let iobUsed = 0;

  if (input.glucoseMgdl === null) {
    warnings.push({ code: 'no_glucose', message: 'Sin glucemia: no se calculó corrección.' });
  } else {
    correctionRaw = (input.glucoseMgdl - input.targetMgdl) / input.isfMgdlPerU;

    if (correctionRaw > 0) {
      iobUsed = Math.min(iob, correctionRaw);
      correctionApplied = correctionRaw - iobUsed;
      if (iob > 0 && iob >= correctionRaw) {
        warnings.push({
          code: 'iob_covers_correction',
          message: `Tenés ${fmt(iob)} U activas; no hace falta corregir.`,
        });
      } else if (iob > 0) {
        warnings.push({
          code: 'iob_reduced_correction',
          message: `Se descontaron ${fmt(iob)} U de insulina activa de la corrección.`,
        });
      }
    } else if (correctionRaw < 0) {
      if (iob > 0) {
        correctionApplied = 0;
        warnings.push({
          code: 'negative_correction_ignored_iob',
          message: `Estás por debajo del objetivo, pero tenés ${fmt(iob)} U activas: no se restó nada para no descontar dos veces.`,
        });
      } else {
        correctionApplied = Math.max(correctionRaw, -meal);
        warnings.push({
          code: 'below_target_reduced',
          message: 'Estás por debajo del objetivo: se redujo el bolo.',
        });
        if (correctionRaw < -meal) {
          warnings.push({
            code: 'negative_correction_capped',
            message: 'La corrección negativa es mayor que el bolo de comida: el bolo queda en 0. Considerá comer sin insulina y volvé a medir.',
          });
        }
      }
    }
  }

  const totalRaw = Math.max(0, meal + correctionApplied);
  const totalRounded = roundToIncrement(totalRaw, input.penIncrementU);
  const exceededMax = totalRounded > input.maxBolusU;
  if (exceededMax) {
    warnings.push({
      code: 'exceeds_max',
      message: `El bolo (${fmt(totalRounded)} U) supera tu dosis máxima de ${fmt(input.maxBolusU)} U. Revisá los datos o consultá a tu médico.`,
    });
  }

  const status: BolusStatus = exceededMax ? 'blocked_max' : 'ok';
  return {
    status,
    canConfirm: status === 'ok',
    mealBolusU: r2(meal),
    correctionRawU: r2(correctionRaw),
    correctionAppliedU: r2(correctionApplied),
    iobUsedU: r2(iobUsed),
    totalRawU: r2(totalRaw),
    totalRoundedU: totalRounded,
    exceededMax,
    warnings,
  };
}
