import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { formatHHMM, MASCOT_DESCRIPTIONS, MASCOT_NAMES, type GreetingSettings, type MascotKind } from '../../src/domain';
import { getGreetingSettings, saveGreetingSettings } from '../../src/data/repositories/reminders';
import { saveMascotSettings, type MascotSettings } from '../../src/data/repositories/settings';
import { useApp } from '../../src/features/app/AppContext';
import { Mascot } from '../../src/features/mascot/Mascot';
import {
  requestPermission, sendTestNotification, setMascotForNotifications, syncScheduledReminders,
} from '../../src/services/notifications/notifications';
import { Button, Card, CardTitle, Chip, Row, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';
import { PressScale } from '../../src/ui/motion';
import { cardShadow, usePalette } from '../../src/ui/theme';

const KINDS: MascotKind[] = ['gota', 'pluma', 'medi'];
const GREETING_TIMES = [7 * 60, 8 * 60, 8 * 60 + 30, 9 * 60, 10 * 60];

export default function MascotaAjustes() {
  const db = useSQLiteContext();
  const { settings, reload } = useApp();
  const p = usePalette();
  const m = settings.mascot;
  const [greeting, setGreeting] = useState<GreetingSettings | null>(null);

  useFocusEffect(
    useCallback(() => {
      getGreetingSettings(db).then(setGreeting).catch(showError);
    }, [db]),
  );

  async function update(patch: Partial<MascotSettings>) {
    try {
      const next = { ...m, ...patch };
      await saveMascotSettings(db, next);
      setMascotForNotifications(next);
      await reload();
    } catch (e) {
      showError(e);
    }
  }

  async function updateGreeting(g: GreetingSettings) {
    try {
      await saveGreetingSettings(db, g);
      setGreeting(g);
      await syncScheduledReminders(db);
    } catch (e) {
      showError(e);
    }
  }

  async function test(kind: 'reminder' | 'alert') {
    if ((await requestPermission()) !== 'granted') {
      Alert.alert('Permiso', 'Primero tenés que permitir las notificaciones.');
      return;
    }
    await sendTestNotification(kind === 'alert' ? 'hypo_recheck' : null);
    Alert.alert('Listo', 'En 5 segundos te llega una notificación de prueba.');
  }

  return (
    <Screen>
      <Card>
        <CardTitle icon="emoticon-happy-outline">Tu mascota</CardTitle>
        <T muted size={14}>
          Aparece en el inicio, cambia de cara según tu glucemia y firma los recordatorios. Con una glucemia baja nunca te
          sugiere insulina: te pide azúcar y volver a medir.
        </T>
        <Row>
          <Chip label="Activada" selected={m.enabled} onPress={() => update({ enabled: true })} />
          <Chip label="Apagada" selected={!m.enabled} onPress={() => update({ enabled: false })} />
        </Row>
      </Card>

      {m.enabled ? (
        <>
          <T bold size={18}>Elegí tu compañía</T>
          <Row gap={10}>
            {KINDS.map((k) => {
              const selected = m.kind === k;
              return (
                <PressScale
                  key={k}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${MASCOT_NAMES[k]}, ${MASCOT_DESCRIPTIONS[k]}`}
                  outerStyle={{ flex: 1 }}
                  onPress={() => update({ kind: k })}
                  style={[
                    { backgroundColor: p.card, borderRadius: 20, paddingVertical: 12, alignItems: 'center', gap: 4, borderWidth: 2, borderColor: selected ? p.primary : 'transparent' },
                    cardShadow(p),
                  ]}
                >
                  <Mascot kind={k} mood={selected ? 'proud' : 'happy'} size={78} value="112" />
                  <T bold size={15}>{MASCOT_NAMES[k]}</T>
                  <T muted size={11} center>{MASCOT_DESCRIPTIONS[k]}</T>
                </PressScale>
              );
            })}
          </Row>

          <Card>
            <CardTitle icon="music-note-outline">Sonido de los recordatorios</CardTitle>
            <T muted size={14}>
              Con el sonido de {MASCOT_NAMES[m.kind]}, los recordatorios suenan con una campanita alegre, y el de volver a medir
              después de una hipo con uno más insistente.
            </T>
            <Row>
              <Chip label={`De ${MASCOT_NAMES[m.kind]}`} selected={m.sound} onPress={() => update({ sound: true })} />
              <Chip label="Del celular" selected={!m.sound} onPress={() => update({ sound: false })} />
            </Row>
            <Row gap={8}>
              <View style={{ flex: 1 }}><Button kind="secondary" icon="bell-ring-outline" title="Probar" onPress={() => test('reminder')} /></View>
              <View style={{ flex: 1 }}><Button kind="secondary" icon="alert-outline" title="Probar alerta" onPress={() => test('alert')} /></View>
            </Row>
          </Card>

          {greeting ? (
            <Card>
              <CardTitle icon="weather-sunny">Saludo de la mañana</CardTitle>
              <T muted size={14}>
                {MASCOT_NAMES[m.kind]} te saluda todos los días con una frase distinta. Si ya mediste esa mañana, no te molesta.
              </T>
              <Row wrap>
                <Chip label="Apagado" selected={!greeting.enabled} onPress={() => updateGreeting({ ...greeting, enabled: false })} />
                {GREETING_TIMES.map((t) => (
                  <Chip
                    key={t}
                    label={formatHHMM(t)}
                    selected={greeting.enabled && greeting.timeOfDayMin === t}
                    onPress={() => updateGreeting({ enabled: true, timeOfDayMin: t })}
                  />
                ))}
              </Row>
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
