import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { listRecentHistory, type HistoryEntry } from '../../src/data/repositories/meals';
import { useApp } from '../../src/features/app/AppContext';
import { EntryRow } from '../../src/features/history/EntryRow';
import { dayLabel } from '../../src/features/history/time';
import { Button, Screen, T } from '../../src/ui/components';
import { FadeIn } from '../../src/ui/motion';

const PAGE = 50;

/** Todo lo registrado, agrupado por día. Tocá un registro para corregirlo o borrarlo. */
export default function Historial() {
  const db = useSQLiteContext();
  const { dataVersion } = useApp();
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [more, setMore] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      listRecentHistory(db, PAGE).then((h) => {
        if (!alive) return;
        setItems(h);
        setMore(h.length === PAGE);
      });
      return () => {
        alive = false;
      };
    }, [db, dataVersion]),
  );

  async function loadMore() {
    const last = items[items.length - 1];
    if (!last) return;
    const h = await listRecentHistory(db, PAGE, last.ts);
    setItems((x) => [...x, ...h]);
    setMore(h.length === PAGE);
  }

  let lastDay = '';
  return (
    <Screen>
      <T muted size={14}>Tocá un registro para corregirlo o borrarlo.</T>
      {items.length === 0 ? <T muted>Todavía no hay registros.</T> : null}
      {items.map((h, n) => {
        const day = dayLabel(h.ts);
        const header = day !== lastDay ? day : null;
        lastDay = day;
        return (
          <FadeIn key={`${h.kind}-${h.id}`} index={n % PAGE} style={{ gap: 8 }}>
            {header ? <T bold size={18}>{header}</T> : null}
            <EntryRow h={h} />
          </FadeIn>
        );
      })}
      {more && items.length > 0 ? <Button kind="secondary" title="Ver más" onPress={loadMore} /> : null}
    </Screen>
  );
}
