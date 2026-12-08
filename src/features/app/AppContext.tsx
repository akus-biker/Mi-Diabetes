import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getActiveProfile, type StoredProfile } from '../../data/repositories/profile';
import { getSettings, type AppSettings } from '../../data/repositories/settings';
import { updateGlucoseWidget } from '../widget/updateWidget';

interface AppState {
  settings: AppSettings;
  profile: StoredProfile | null;
  /** Cambia cada vez que se guarda algo, para que las pantallas recarguen. */
  dataVersion: number;
  reload: () => Promise<void>;
  bumpData: () => void;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const db = useSQLiteContext();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [profile, setProfile] = useState<StoredProfile | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const reload = useCallback(async () => {
    const [s, p] = await Promise.all([getSettings(db), getActiveProfile(db)]);
    setSettings(s);
    setProfile(p);
  }, [db]);

  useEffect(() => {
    reload();
  }, [reload]);

  const bumpData = useCallback(() => setDataVersion((v) => v + 1), []);

  // Widget de la pantalla de inicio: se redibuja al abrir la app y cada vez que cambian datos o ajustes.
  useEffect(() => {
    if (settings) updateGlucoseWidget(db).catch(() => {});
  }, [db, dataVersion, settings, profile]);

  if (!settings) return <>{fallback}</>;
  return (
    <Ctx.Provider value={{ settings, profile, dataVersion, reload, bumpData }}>{children}</Ctx.Provider>
  );
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp fuera de AppProvider');
  return v;
}
