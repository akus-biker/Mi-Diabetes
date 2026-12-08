import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { formatGlucose, formatNumber, glucoseUnitLabel, hoursWithoutGlucose, type NoGlucoseSettings } from '../src/domain';
import { getLatestGlucose, type GlucoseReading } from '../src/data/repositories/glucose';
import { listRecentHistory, type HistoryEntry } from '../src/data/repositories/meals';
import { getNoGlucoseSettings } from '../src/data/repositories/reminders';
import { describeEntry, editHref } from '../src/features/history/describe';
import { useApp } from '../src/features/app/AppContext';
import { useIob } from '../src/features/app/useIob';
import { mealFlow } from '../src/features/bolus/mealFlow';
import { CONTEXT_LABELS, formatTime, timeAgo } from '../src/i18n/es';
import { requestPermission } from '../src/services/notifications/notifications';
import { Banner, Button, Card, HistoryRow, Row, Screen, T } from '../src/ui/components';
import { glucoseColor, usePalette } from '../src/ui/theme';

export default function Home() {
  const db = useSQLiteContext();
  const { settings, profile, dataVersion } = useApp();
  const p = usePalette();
  const iob = useIob();
  const [last, setLast] = useState<GlucoseReading | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [noGlucose, setNoGlucose] = useState<NoGlucoseSettings | null>(null);
  const ready = !!settings.disclaimerAcceptedAt && !!profile;

  // La primera vez, Android pide permiso para mostrar notificaciones (recordatorios).
  useEffect(() => {
    if (ready) requestPermission().catch(() => {});
  }, [ready]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([getLatestGlucose(db), listRecentHistory(db, 12), getNoGlucoseSettings(db)]).then(([g, h, ng]) => {
        if (!alive) return;
        setLast(g);
        setHistory(h);
        setNoGlucose(ng);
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
  const hoursNoGlucose = noGlucose && last ? hoursWithoutGlucose(last.ts, noGlucose, Date.now()) : null;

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
      {hoursNoGlucose !== null ? (
        <Banner kind="warning">
          <T bold>Hace {hoursNoGlucose} horas que no medís</T>
          <Button kind="secondary" title="🩸 Medir ahora" onPress={() => router.push('/glucemia/nueva')} />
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
      {history.length > 0 ? <T muted size={14}>Tocá un registro para corregirlo o borrarlo.</T> : null}
      {history.map((h) => (
        <HistoryRow
          key={`${h.kind}-${h.id}`}
          time={formatTime(h.ts)}
          text={describeEntry(h, unit, settings.carbUnit, settings.gramsPerPortion)}
          onPress={() => router.push(editHref(h))}
        />
      ))}
      {history.length > 0 ? <Button kind="secondary" title="Ver todo el historial" onPress={() => router.push('/historial')} /> : null}
    </Screen>
  );
}

