import { router } from 'expo-router';
import type { HistoryEntry } from '../../data/repositories/meals';
import { formatTime } from '../../i18n/es';
import { HistoryRow } from '../../ui/components';
import { glucoseColor, usePalette } from '../../ui/theme';
import { useApp } from '../app/AppContext';
import { describeEntry, editHref, entryIcon } from './describe';

/** Línea del historial con su ícono; en las glucemias el ícono toma el color del estado. */
export function EntryRow({ h, grouped, first }: { h: HistoryEntry; grouped?: boolean; first?: boolean }) {
  const { settings, profile } = useApp();
  const p = usePalette();
  const color = h.kind === 'glucose' && profile
    ? glucoseColor(p, h.value, settings.hypoThreshold, settings.hyperThreshold, profile.rangeLowMgdl, profile.rangeHighMgdl)
    : p.primary;
  return (
    <HistoryRow
      time={formatTime(h.ts)}
      text={describeEntry(h, settings.glucoseUnit, settings.carbUnit, settings.gramsPerPortion)}
      icon={entryIcon(h)}
      iconColor={color}
      onPress={() => router.push(editHref(h))}
      grouped={grouped}
      first={first}
    />
  );
}
