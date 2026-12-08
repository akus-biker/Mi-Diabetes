import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { formatGlucose, formatNumber, glucoseUnitLabel, hoursWithoutGlucose, type NoGlucoseSettings } from '../src/domain';
import { getLatestGlucose, type GlucoseReading } from '../src/data/repositories/glucose';
import { listRecentHistory, type HistoryEntry } from '../src/data/repositories/meals';
import { getNoGlucoseSettings } from '../src/data/repositories/reminders';
import { EntryRow } from '../src/features/history/EntryRow';
import { useApp } from '../src/features/app/AppContext';
import { useIob } from '../src/features/app/useIob';
import { mealFlow } from '../src/features/bolus/mealFlow';
import { CONTEXT_LABELS, timeAgo } from '../src/i18n/es';
import { requestPermission } from '../src/services/notifications/notifications';
import { Banner, Button, Card, Row, Screen, Shortcut, T, Tile } from '../src/ui/components';
import { glucoseColor, glucoseStatusLabel, usePalette } from '../src/ui/theme';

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

  const onHeader = { color: p.headerText };
  return (
    <Screen>
      {/* Encabezado de color con la última glucemia y la insulina activa. */}
      <View
        style={{
          backgroundColor: p.header, marginHorizontal: -16, marginTop: -16, paddingHorizontal: 20,
          paddingTop: 8, paddingBottom: 22, borderBottomLeftRadius: 26, borderBottomRightRadius: 26,
          flexDirection: 'row', alignItems: 'flex-end', gap: 16,
        }}
      >
        <View style={{ flex: 3, gap: 2 }}>
          <T size={14} color={p.headerMuted}>Última glucemia</T>
          {last ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
                <T size={52} bold color={onHeader.color}>{formatGlucose(last.valueMgdl, unit)}</T>
                <View style={{ marginBottom: 10 }}><T color={p.headerMuted}>{glucoseUnitLabel(unit)}</T></View>
              </View>
              <View style={{ alignSelf: 'flex-start', backgroundColor: color, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 }}>
                <T size={13} bold color={p.card}>
                  {glucoseStatusLabel(last.valueMgdl, settings.hypoThreshold, settings.hyperThreshold, profile.rangeLowMgdl, profile.rangeHighMgdl)}
                </T>
              </View>
              <T size={14} color={p.headerMuted}>{timeAgo(last.ts)} · {CONTEXT_LABELS[last.context]}</T>
            </>
          ) : (
            <T color={p.headerMuted}>Todavía no cargaste ninguna</T>
          )}
        </View>
        <View style={{ flex: 2, gap: 2 }}>
          <T size={14} color={p.headerMuted}>Insulina activa</T>
          <T size={36} bold color={onHeader.color}>{iob === null ? '–' : formatNumber(iob, 1)}</T>
          <T size={14} color={p.headerMuted}>unidades</T>
        </View>
      </View>

      {isHypo ? (
        <Banner kind="danger">
          <T bold>Hipoglucemia</T>
          <T>{settings.hypoMessage}</T>
        </Banner>
      ) : null}
      {hoursNoGlucose !== null ? (
        <Banner kind="warning">
          <T bold>Hace {hoursNoGlucose} horas que no medís</T>
          <Button kind="secondary" icon="water" title="Medir ahora" onPress={() => router.push('/glucemia/nueva')} />
        </Banner>
      ) : null}
      {isHyper ? <Banner kind="warning">Glucemia alta. Revisá cetonas si te lo indicó tu médico y seguí sus indicaciones.</Banner> : null}

      <Button
        big
        icon="silverware-fork-knife"
        title="Voy a comer"
        onPress={() => {
          mealFlow.reset();
          router.push('/voy-a-comer/carbos');
        }}
      />
      <Row gap={10}>
        <Tile title="Glucemia" icon="water-outline" iconColor={p.danger} onPress={() => router.push('/glucemia/nueva')} />
        <Tile title="Insulina" icon="needle" onPress={() => router.push('/insulina/nueva')} />
      </Row>
      <Card style={{ paddingVertical: 12 }}>
        <Row gap={4}>
          <Shortcut title="Alimentos" icon="basket-outline" onPress={() => router.push('/alimentos')} />
          <Shortcut title="Tratamiento" icon="account-outline" onPress={() => router.push('/perfil')} />
          <Shortcut title="Reportes" icon="chart-box-outline" onPress={() => router.push('/reportes')} />
          <Shortcut title="Ajustes" icon="cog-outline" onPress={() => router.push('/ajustes')} />
        </Row>
      </Card>

      <T bold size={18}>Últimos registros</T>
      {history.length === 0 ? <T muted>Acá vas a ver tus glucemias, comidas e insulina.</T> : null}
      {history.length > 0 ? <T muted size={14}>Tocá un registro para corregirlo o borrarlo.</T> : null}
      {history.map((h) => (
        <EntryRow key={`${h.kind}-${h.id}`} h={h} />
      ))}
      {history.length > 0 ? <Button kind="secondary" icon="history" title="Ver todo el historial" onPress={() => router.push('/historial')} /> : null}
    </Screen>
  );
}
