import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { HeroCard } from '../src/features/home/HeroCard';
import { MascotCard } from '../src/features/mascot/MascotCard';
import { hoursWithoutGlucose, type NoGlucoseSettings } from '../src/domain';
import { getLatestGlucose, listGlucoseSince, type GlucoseReading } from '../src/data/repositories/glucose';
import { listRecentHistory, type HistoryEntry } from '../src/data/repositories/meals';
import { getNoGlucoseSettings } from '../src/data/repositories/reminders';
import { EntryRow } from '../src/features/history/EntryRow';
import { useApp } from '../src/features/app/AppContext';
import { useIob } from '../src/features/app/useIob';
import { mealFlow } from '../src/features/bolus/mealFlow';
import { requestPermission } from '../src/services/notifications/notifications';
import { Banner, Button, Card, Icon, IconSquircle, Row, Screen, T, Tile } from '../src/ui/components';
import { FadeIn, PressScale } from '../src/ui/motion';
import { cardShadow, usePalette } from '../src/ui/theme';

export default function Home() {
  const db = useSQLiteContext();
  const { settings, profile, dataVersion } = useApp();
  const p = usePalette();
  const iob = useIob();
  const [last, setLast] = useState<GlucoseReading | null>(null);
  const [today, setToday] = useState<GlucoseReading[]>([]);
  const [recent, setRecent] = useState<GlucoseReading[]>([]);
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
      const midnight = new Date();
      midnight.setHours(0, 0, 0, 0);
      Promise.all([
        getLatestGlucose(db), listRecentHistory(db, 8), getNoGlucoseSettings(db),
        // 30 días: para la racha de días midiéndote que festeja la mascota.
        listGlucoseSince(db, midnight.getTime() - 30 * 24 * 3600_000),
      ]).then(([g, h, ng, month]) => {
        if (!alive) return;
        setLast(g);
        setRecent(month);
        setToday(month.filter((r) => r.ts >= midnight.getTime()));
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

  const isHypo = last && last.valueMgdl < settings.hypoThreshold && Date.now() - last.ts < 60 * 60_000;
  const isHyper = last && last.valueMgdl > settings.hyperThreshold && Date.now() - last.ts < 60 * 60_000;
  const hoursNoGlucose = noGlucose && last ? hoursWithoutGlucose(last.ts, noGlucose, Date.now()) : null;

  let i = 0; // orden de aparición (cada bloque entra un poquito después del anterior)
  return (
    <Screen top>
      <FadeIn index={i++}>
        <Row gap={10}>
          <View style={{ flex: 1 }}><T size={26} bold>Mi Diabetes</T></View>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Ajustes"
            onPress={() => router.push('/ajustes')}
            scaleTo={0.9}
            style={[{ width: 44, height: 44, borderRadius: 15, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }, cardShadow(p)]}
          >
            <Icon name="cog-outline" size={22} color={p.muted} />
          </PressScale>
        </Row>
      </FadeIn>

      <FadeIn index={i++}>
        <PressScale accessibilityRole="button" accessibilityHint="Abre los reportes" scaleTo={0.98} onPress={() => router.push('/reportes')}>
          <HeroCard
            last={last}
            today={today}
            iob={iob}
            unit={settings.glucoseUnit}
            hypo={settings.hypoThreshold}
            hyper={settings.hyperThreshold}
            low={profile.rangeLowMgdl}
            high={profile.rangeHighMgdl}
          />
        </PressScale>
      </FadeIn>

      {settings.mascot.enabled ? (
        <FadeIn index={i++}>
          <MascotCard
            kind={settings.mascot.kind}
            last={last}
            recent={recent}
            unit={settings.glucoseUnit}
            hypo={settings.hypoThreshold}
            hyper={settings.hyperThreshold}
            low={profile.rangeLowMgdl}
            high={profile.rangeHighMgdl}
          />
        </FadeIn>
      ) : null}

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

      <FadeIn index={i++}>
        <PressScale
          accessibilityRole="button"
          haptic="medium"
          onPress={() => {
            mealFlow.reset();
            router.push('/voy-a-comer/carbos');
          }}
          style={[{ backgroundColor: p.card, borderRadius: 24, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }, cardShadow(p)]}
        >
          <IconSquircle name="silverware-fork-knife" color={p.primaryText} bg={p.primary} size={54} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={19} bold>Voy a comer</T>
            <T size={14} muted>Contá carbos y calculá el bolo</T>
          </View>
          <Icon name="chevron-right" size={26} color={p.muted} />
        </PressScale>
      </FadeIn>

      <FadeIn index={i++} style={{ gap: 12 }}>
        <Row gap={12}>
          <Tile title="Glucemia" icon="water-outline" accent="glucose" onPress={() => router.push('/glucemia/nueva')} />
          <Tile title="Insulina" icon="needle" accent="insulin" onPress={() => router.push('/insulina/nueva')} />
        </Row>
        <Row gap={12}>
          <Tile title="Alimentos" icon="basket-outline" accent="foods" onPress={() => router.push('/alimentos')} />
          <Tile title="Reportes" icon="chart-line" accent="reports" onPress={() => router.push('/reportes')} />
        </Row>
      </FadeIn>
      <FadeIn index={i++}>
        <PressScale
          accessibilityRole="button"
          onPress={() => router.push('/perfil')}
          scaleTo={0.98}
          style={[{ backgroundColor: p.card, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }, cardShadow(p)]}
        >
          <Icon name="account-heart-outline" size={22} color={p.primary} />
          <View style={{ flex: 1 }}><T size={15}>Mi tratamiento</T></View>
          <Icon name="chevron-right" size={20} color={p.muted} />
        </PressScale>
      </FadeIn>

      <FadeIn index={i++}>
        <Row gap={8}>
          <View style={{ flex: 1 }}><T bold size={18}>Últimos registros</T></View>
          {history.length > 0 ? (
            <PressScale accessibilityRole="button" onPress={() => router.push('/historial')} hitSlop={10}>
              <T size={14} bold color={p.primary}>Ver todo</T>
            </PressScale>
          ) : null}
        </Row>
      </FadeIn>
      <FadeIn index={i++}>
        {history.length === 0 ? (
          <T muted>Acá vas a ver tus glucemias, comidas e insulina.</T>
        ) : (
          <Card style={{ paddingVertical: 4, gap: 0 }}>
            {history.map((h, n) => (
              <EntryRow key={`${h.kind}-${h.id}`} h={h} grouped first={n === 0} />
            ))}
          </Card>
        )}
      </FadeIn>
      {history.length > 0 ? <T muted size={13} center>Tocá un registro para corregirlo o borrarlo.</T> : null}
    </Screen>
  );
}
