import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { calculateIob } from '../../domain';
import { listDosesSince } from '../../data/repositories/insulin';
import { useApp } from './AppContext';

/** Insulina activa ahora. Se recalcula cada minuto y cuando se guarda algo. */
export function useIob(): number | null {
  const db = useSQLiteContext();
  const { profile, dataVersion } = useApp();
  const [iob, setIob] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!profile) {
      setIob(null);
      return;
    }
    let alive = true;
    const now = Date.now();
    listDosesSince(db, now - profile.insulinDurationMin * 60_000).then((doses) => {
      if (!alive) return;
      setIob(
        calculateIob(doses, now, {
          model: profile.iobModel,
          durationMin: profile.insulinDurationMin,
          peakMin: profile.iobPeakMin,
        }),
      );
    });
    return () => {
      alive = false;
    };
  }, [db, profile, dataVersion, tick]);

  return iob;
}
