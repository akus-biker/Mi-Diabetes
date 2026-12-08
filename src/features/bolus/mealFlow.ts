import { useSyncExternalStore } from 'react';
import type { SegmentLabel } from '../../domain';
import type { MealItemDraft } from '../../data/repositories/meals';

/**
 * Estado del flujo "Voy a comer" (carbos → glucemia → bolo), compartido entre pantallas.
 * Vive solo en memoria: si cerrás la app a mitad, arrancás de nuevo.
 */
export interface MealFlowState {
  startedAt: number;
  mealType: SegmentLabel | null;
  items: MealItemDraft[];
  carbsConfirmed: boolean;
  glucose:
    | { kind: 'existing'; id: string; valueMgdl: number; ts: number }
    | { kind: 'new'; valueMgdl: number; confirmed: boolean }
    | { kind: 'none' }
    | null;
}

const initial = (): MealFlowState => ({
  startedAt: Date.now(),
  mealType: null,
  items: [],
  carbsConfirmed: false,
  glucose: null,
});

let state = initial();
const listeners = new Set<() => void>();

export const mealFlow = {
  get: () => state,
  set(patch: Partial<MealFlowState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  reset() {
    state = initial();
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function useMealFlow(): MealFlowState {
  return useSyncExternalStore(mealFlow.subscribe, mealFlow.get, mealFlow.get);
}
