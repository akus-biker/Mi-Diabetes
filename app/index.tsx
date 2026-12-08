import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { formatGlucose, formatNumber, glucoseUnitLabel, formatCarbs, type GlucoseContext, type SegmentLabel } from '../src/domain';
import { getLatestGlucose, type GlucoseReading } from '../src/data/repositories/glucose';
import { listRecentHistory, type HistoryEntry } from '../src/data/repositories/meals';
import { useApp } from '../src/features/app/AppContext';
import { useIob } from '../src/features/app/useIob';
import { mealFlow } from '../src/features/bolus/mealFlow';
import { CONTEXT_LABELS, SEGMENT_LABELS, formatTime, siteLabel, timeAgo } from '../src/i18n/es';
import { requestPermission } from '../src/services/notifications/notifications';
import { Banner, Button, Card, Row, Screen, T } from '../src/ui/components';
import { glucoseColor, usePalette } from '../src/ui/theme';

export default function Home() {
  const db = useSQLiteContext();
  const { settings, profile, dataVersion } = useApp();
  const p = usePalette();
  const iob = useIob();
  const [last, setLast] = useState<GlucoseReading | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const ready = !!settings.disclaimerAcceptedAt && !!profile;

  // La primera vez, Android pide permiso para mostrar notificaciones (recordatorios).
  useEffect(() => {
    if (ready) requestPermission().catch(() => {});
  }, [ready]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([getLatestGlucose(db), listRecentHistory(db, 12)]).then(([g, h]) => {
        if (!alive) return;
        setLast(g);
        setHistory(h);
      });
      return () => {
        alive = false;
      };
    }, [db, dataVersion]),
  );

  if (!settings.disclaimerAcceptedAt) return <Redirect href="/bienvenida" />;
  if (!profile) return <Redirect href="/perfil" />;

  const unit = settings.glucoseUnit;
  const color = last
    ? glucoseColor(p, last.valueMgdl, settings.hypoThreshold, settings.hyperThreshold, profile.rangeLowMgdl, profile.rangeHighMgdl)
    : p.muted;
  const isHypo = last && last.valueMgdl < settings.hypoThreshold && Date.now() - last.ts < 60 * 60_000;
  const isHyper = last && last.valueMgdl > settings.hyperThreshold && Date.now() - last.ts < 60 * 60_000;

  return (
    <Screen>
      <Row gap={12}>
        <Card style={{ flex: 3 }}>
          <T muted size={14}>Última glucemia</T>
          {last ? (
            <>
              <Row gap={6}>
                <T size={44} bold color={color}>{formatGlucose(last.valueMgdl, unit)}</T>
                <T muted>{glucoseUnitLabel(unit)}</T>
              </Row>
              <T muted size={14}>{timeAgo(last.ts)} · {CONTEXT_LABELS[last.context]}</T>
            </>
          ) : (
            <T muted>Todavía no cargaste ninguna</T>
          )}
        </Card>
        <Card style={{ flex: 2 }}>
          <T muted size={14}>Insulina activa</T>
          <T size={36} bold>{iob === null ? '–' : formatNumber(iob, 1)}</T>
          <T muted size={14}>unidades</T>
        </Card>
      </Row>

      {isHypo ? (
        <Banner kind="danger">
          <T bold>Hipoglucemia</T>
          <T>{settings.hypoMessage}</T>
        </Banner>
      ) : null}
      {isHyper ? <Banner kind="warning">Glucemia alta. Revisá cetonas si te lo indicó tu médico y seguí sus indicaciones.</Banner> : null}

      <Button
        big
        title="🍽  Voy a comer"
        onPress={() => {
          mealFlow.reset();
          router.push('/voy-a-comer/carbos');
        }}
      />
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button big kind="secondary" title="🩸 Glucemia" onPress={() => router.push('/glucemia/nueva')} /></View>
        <View style={{ flex: 1 }}><Button big kind="secondary" title="💉 Insulina" onPress={() => router.push('/insulina/nueva')} /></View>
      </Row>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button kind="secondary" title="Alimentos" onPress={() => router.push('/alimentos')} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" title="Tratamiento" onPress={() => router.push('/perfil')} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" title="Ajustes" onPress={() => router.push('/ajustes')} /></View>
      </Row>
      <Button kind="secondary" title="📊 Reportes y HbA1c" onPress={() => router.push('/reportes')} />

      <T bold size={18}>Últimos registros</T>
      {history.length === 0 ? <T muted>Acá vas a ver tus glucemias, comidas e insulina.</T> : null}
      {history.map((h) => (
        <Card key={`${h.kind}-${h.id}`} style={{ paddingVertical: 10 }}>
          <Row gap={10}>
            <T muted size={14}>{formatTime(h.ts)}</T>
            <View style={{ flex: 1 }}>
              <T>{describe(h, unit, settings.carbUnit, settings.gramsPerPortion)}</T>
            </View>
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

function describe(
  h: HistoryEntry, unit: 'mg_dl' | 'mmol_l', carbUnit: 'grams' | 'portions', gpp: number,
): string {
  if (h.kind === 'glucose') {
    return `🩸 ${formatGlucose(h.value, unit)} ${glucoseUnitLabel(unit)} · ${CONTEXT_LABELS[h.detail as GlucoseContext] ?? ''}`;
  }
  if (h.kind === 'meal') {
    return `🍽 ${SEGMENT_LABELS[h.detail as SegmentLabel] ?? 'Comida'} · ${formatCarbs(h.value, carbUnit, gpp)}`;
  }
  const [kind, site] = (h.detail ?? '').split('|');
  return `💉 ${formatNumber(h.value, 1)} U ${kind === 'basal' ? 'basal' : 'rápida'}${site ? ` · ${siteLabel(site)}` : ''}`;
}
