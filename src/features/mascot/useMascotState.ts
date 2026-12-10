import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { mascotState, type MascotState } from '../../domain';
import { getLatestGlucose, listGlucoseSince, type GlucoseReading } from '../../data/repositories/glucose';
import { useApp } from '../app/AppContext';

const DAY = 24 * 3600_000;

/** Última glucemia y las de los últimos 30 días; se recargan cada vez que se guarda algo. */
export function useGlucoseForMascot() {
  const db = useSQLiteContext();
  const { dataVersion } = useApp();
  const [data, setData] = useState<{ last: GlucoseReading | null; recent: GlucoseReading[] }>({ last: null, recent: [] });
  useEffect(() => {
    let alive = true;
    Promise.all([getLatestGlucose(db), listGlucoseSince(db, Date.now() - 30 * DAY)])
      .then(([last, recent]) => { if (alive) setData({ last, recent }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [db, dataVersion]);
  return data;
}

/** Cara y mensaje de la mascota ahora (se actualiza cada minuto). */
export function useMascotState(): { state: MascotState; last: GlucoseReading | null } {
  const { settings, profile } = useApp();
  const { last, recent } = useGlucoseForMascot();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const state = mascotState({
    last, recent, nowMs: now,
    hypo: settings.hypoThreshold, hyper: settings.hyperThreshold,
    rangeLow: profile?.rangeLowMgdl ?? 70, rangeHigh: profile?.rangeHighMgdl ?? 180,
  });
  return { state, last };
}
