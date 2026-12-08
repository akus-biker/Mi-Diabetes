import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { suggestSite, type InsulinKind, type SiteUse } from '../../domain';
import { listSiteHistory } from '../../data/repositories/insulin';
import { useApp } from '../app/AppContext';

/** Historial de zonas y la sugerida para este tipo de insulina. */
export function useSites(kind: InsulinKind) {
  const db = useSQLiteContext();
  const { settings, dataVersion } = useApp();
  const [history, setHistory] = useState<SiteUse[] | null>(null);

  useEffect(() => {
    let alive = true;
    listSiteHistory(db).then((h) => alive && setHistory(h));
    return () => {
      alive = false;
    };
  }, [db, dataVersion]);

  const areas = settings.zoneAreas[kind];
  const suggested = history ? suggestSite(history, areas) : null;
  return { history: history ?? [], areas, suggested, loaded: history !== null };
}
