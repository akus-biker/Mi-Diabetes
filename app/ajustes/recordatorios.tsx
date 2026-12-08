import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import {
  ALL_DAYS, DAY_NAMES, NO_GLUCOSE_HOURS, dayInMask, describeDays, formatHHMM, parseTimeOfDay,
  type BasalReminder, type FollowUpSettings, type NoGlucoseSettings, type PreMealReminder,
} from '../../src/domain';
import {
  deleteBasalReminder, deletePreMealReminder, getFollowUpSettings, getNoGlucoseSettings, listBasalReminders,
  listPreMealReminders, saveBasalReminder, saveFollowUpSettings, saveNoGlucoseSettings, savePreMealReminder,
} from '../../src/data/repositories/reminders';
import {
  getExactAlarmGranted, getPermission, openExactAlarmSettings, requestPermission, sendTestNotification,
  syncScheduledReminders, type PermissionState,
} from '../../src/services/notifications/notifications';
import { Banner, Button, Card, CardTitle, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { usePalette } from '../../src/ui/theme';
import { confirmAsync, showError } from '../../src/ui/confirm';

interface Draft {
  type: 'basal' | 'pre_meal';
  id?: string;
  time: string;
  daysMask: number;
  nagAfterMin: number | null;
  enabled: boolean;
}

const NAG_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'No', value: null },
  { label: '30 min', value: 30 },
  { label: '1 hora', value: 60 },
];

export default function Recordatorios() {
  const db = useSQLiteContext();
  const p = usePalette();
  const [perm, setPerm] = useState<PermissionState | null>(null);
  const [exact, setExact] = useState(true);
  const [basal, setBasal] = useState<BasalReminder[]>([]);
  const [preMeal, setPreMeal] = useState<PreMealReminder[]>([]);
  const [follow, setFollow] = useState<FollowUpSettings | null>(null);
  const [noGlucose, setNoGlucose] = useState<NoGlucoseSettings | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    const [p, e, b, pm, f, ng] = await Promise.all([
      getPermission(), getExactAlarmGranted(), listBasalReminders(db), listPreMealReminders(db),
      getFollowUpSettings(db), getNoGlucoseSettings(db),
    ]);
    setPerm(p);
    setExact(e);
    setBasal(b);
    setPreMeal(pm);
    setFollow(f);
    setNoGlucose(ng);
  }, [db]);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  async function saveDraft() {
    if (!draft) return;
    const minute = parseTimeOfDay(draft.time);
    if (minute === null) {
      Alert.alert('Hora', 'Escribí la hora así: 21:00');
      return;
    }
    try {
      if (draft.type === 'basal') {
        await saveBasalReminder(db, {
          id: draft.id, enabled: draft.enabled, timeOfDayMin: minute, daysMask: draft.daysMask, nagAfterMin: draft.nagAfterMin,
        });
      } else {
        await savePreMealReminder(db, { id: draft.id, enabled: draft.enabled, timeOfDayMin: minute, daysMask: draft.daysMask });
      }
      if ((await requestPermission()) !== 'granted') {
        Alert.alert('Permiso', 'Sin permiso de notificaciones el recordatorio no va a sonar. Activalo en los ajustes de Android.');
      }
      await syncScheduledReminders(db);
      setDraft(null);
      await load();
    } catch (e) {
      showError(e);
    }
  }

  async function remove(d: Draft) {
    if (!d.id) return;
    const what = d.type === 'basal' ? 'de basal' : 'de antes de comer';
    if (!(await confirmAsync('Borrar', `¿Borrar este recordatorio ${what}?`, 'Sí, borrar'))) return;
    if (d.type === 'basal') await deleteBasalReminder(db, d.id);
    else await deletePreMealReminder(db, d.id);
    await syncScheduledReminders(db);
    setDraft(null);
    await load();
  }

  async function updateNoGlucose(next: NoGlucoseSettings) {
    try {
      await saveNoGlucoseSettings(db, next);
      setNoGlucose(next);
      await syncScheduledReminders(db);
    } catch (e) {
      showError(e);
    }
  }

  async function updateFollow(patch: Partial<FollowUpSettings>) {
    if (!follow) return;
    const next = { ...follow, ...patch };
    try {
      await saveFollowUpSettings(db, next);
      setFollow(next);
    } catch (e) {
      showError(e);
    }
  }

  const editor = draft ? (
    <View style={{ gap: 10 }}>
      <Field label="Hora" value={draft.time} onChangeText={(t) => setDraft({ ...draft, time: t })} placeholder="21:00" keyboardType="numbers-and-punctuation" />
      <T muted size={14}>Días</T>
      <Row wrap>
        {DAY_NAMES.map((d, i) => (
          <Chip
            key={d}
            label={d}
            selected={dayInMask(draft.daysMask, i)}
            onPress={() => setDraft({ ...draft, daysMask: draft.daysMask ^ (1 << i) })}
          />
        ))}
        <Chip label="Todos" selected={draft.daysMask === ALL_DAYS} onPress={() => setDraft({ ...draft, daysMask: ALL_DAYS })} />
      </Row>
      {draft.type === 'basal' ? (
        <>
          <T muted size={14}>Si no la registrás, volver a avisar</T>
          <Row wrap>
            {NAG_OPTIONS.map((o) => (
              <Chip key={o.label} label={o.label} selected={draft.nagAfterMin === o.value} onPress={() => setDraft({ ...draft, nagAfterMin: o.value })} />
            ))}
          </Row>
        </>
      ) : null}
      <Row wrap>
        <Chip label="Encendido" selected={draft.enabled} onPress={() => setDraft({ ...draft, enabled: true })} />
        <Chip label="Apagado" selected={!draft.enabled} onPress={() => setDraft({ ...draft, enabled: false })} />
      </Row>
      <Button title="Guardar recordatorio" onPress={saveDraft} />
      {draft.id ? <Button kind="danger" title="Borrar" onPress={() => remove(draft)} /> : null}
      <Button kind="secondary" title="Cancelar" onPress={() => setDraft(null)} />
    </View>
  ) : null;

  return (
    <Screen>
      {perm === 'denied' ? (
        <Banner kind="danger">
          <T bold>Las notificaciones están bloqueadas</T>
          <T>Sin permiso, los recordatorios no suenan. Activalas en los ajustes de Android para Mi Diabetes.</T>
          <Button kind="secondary" title="Abrir ajustes de Android" onPress={() => Linking.openSettings()} />
        </Banner>
      ) : null}
      {perm === 'undetermined' ? (
        <Button title="Permitir notificaciones" onPress={async () => { await requestPermission(); load(); }} />
      ) : null}
      {perm === 'granted' && !exact ? (
        <Banner kind="warning">
          <T>Para que los avisos suenen justo a horario (y no unos minutos tarde), permití "Alarmas y recordatorios".</T>
          <Button kind="secondary" title="Permitir alarmas exactas" onPress={async () => { await openExactAlarmSettings(); load(); }} />
        </Banner>
      ) : null}

      <Card>
        <CardTitle icon="needle">Insulina basal</CardTitle>
        <T muted size={14}>Te avisa a la hora de la basal. Si ya la registraste ese día, no te avisa.</T>
        {basal.length === 0 && draft?.type !== 'basal' ? <T muted>No tenés recordatorios de basal.</T> : null}
        {basal.map((r) => (draft?.id === r.id ? null : (
          <Row key={r.id} gap={8}>
            <View style={{ flex: 1 }}>
              <T bold size={22}>{formatHHMM(r.timeOfDayMin)}{r.enabled ? '' : ' (apagado)'}</T>
              <T muted size={14}>
                {describeDays(r.daysMask)}{r.nagAfterMin ? ` · insiste a los ${r.nagAfterMin} min` : ''}
              </T>
            </View>
            <Button
              kind="secondary"
              title="Editar"
              onPress={() => setDraft({ type: 'basal', id: r.id, time: formatHHMM(r.timeOfDayMin), daysMask: r.daysMask, nagAfterMin: r.nagAfterMin, enabled: r.enabled })}
            />
          </Row>
        )))}
        {draft?.type === 'basal' ? editor : (
          <Button
            kind="secondary"
            title="+ Agregar recordatorio de basal"
            onPress={() => setDraft({ type: 'basal', time: '21:00', daysMask: ALL_DAYS, nagAfterMin: 30, enabled: true })}
          />
        )}
      </Card>

      <Card>
        <CardTitle icon="silverware-fork-knife">Antes de comer</CardTitle>
        <T muted size={14}>Te avisa a la hora de cada comida para que midas y calcules el bolo con "Voy a comer". Si ya registraste esa comida, no te avisa.</T>
        {preMeal.length === 0 && draft?.type !== 'pre_meal' ? <T muted>No tenés recordatorios antes de comer.</T> : null}
        {preMeal.map((r) => (draft?.id === r.id ? null : (
          <Row key={r.id} gap={8}>
            <View style={{ flex: 1 }}>
              <T bold size={22}>{formatHHMM(r.timeOfDayMin)}{r.enabled ? '' : ' (apagado)'}</T>
              <T muted size={14}>{describeDays(r.daysMask)}</T>
            </View>
            <Button
              kind="secondary"
              title="Editar"
              onPress={() => setDraft({ type: 'pre_meal', id: r.id, time: formatHHMM(r.timeOfDayMin), daysMask: r.daysMask, nagAfterMin: null, enabled: r.enabled })}
            />
          </Row>
        )))}
        {draft?.type === 'pre_meal' ? editor : (
          <Button
            kind="secondary"
            title="+ Agregar recordatorio antes de comer"
            onPress={() => setDraft({ type: 'pre_meal', time: '13:00', daysMask: ALL_DAYS, nagAfterMin: null, enabled: true })}
          />
        )}
      </Card>

      {noGlucose ? (
        <Card>
          <T bold size={18}>⏰ Hace rato que no medís</T>
          <T muted size={14}>Si pasan estas horas sin cargar una glucemia, te avisa. De noche (23 a 7 h) no suena: te avisa a las 7.</T>
          <Row wrap>
            <Chip label="Apagado" selected={!noGlucose.enabled} onPress={() => updateNoGlucose({ ...noGlucose, enabled: false })} />
            {NO_GLUCOSE_HOURS.map((h) => (
              <Chip
                key={h}
                label={`${h} h`}
                selected={noGlucose.enabled && noGlucose.hours === h}
                onPress={() => updateNoGlucose({ enabled: true, hours: h })}
              />
            ))}
          </Row>
        </Card>
      ) : null}

      {follow ? (
        <>
          <Card>
            <CardTitle icon="water-outline">Control después del bolo</CardTitle>
            <T muted size={14}>Después de registrar insulina rápida te avisa para medir la glucemia. Si medís antes, no te avisa.</T>
            <Row wrap>
              <Chip label="Apagado" selected={!follow.postBolusEnabled} onPress={() => updateFollow({ postBolusEnabled: false })} />
              {[90, 120, 180].map((m) => (
                <Chip
                  key={m}
                  label={m === 90 ? '1 h 30' : `${m / 60} h`}
                  selected={follow.postBolusEnabled && follow.postBolusMin === m}
                  onPress={() => updateFollow({ postBolusEnabled: true, postBolusMin: m })}
                />
              ))}
            </Row>
          </Card>
          <Card>
            <CardTitle icon="alert-circle-outline" color={p.danger}>Control después de una hipo</CardTitle>
            <T muted size={14}>Si cargás una glucemia baja, te avisa para volver a medir. Este aviso suena a horario aunque el celular esté ahorrando batería.</T>
            <Row wrap>
              <Chip label="Apagado" selected={!follow.hypoEnabled} onPress={() => updateFollow({ hypoEnabled: false })} />
              {[10, 15, 20].map((m) => (
                <Chip
                  key={m}
                  label={`${m} min`}
                  selected={follow.hypoEnabled && follow.hypoMin === m}
                  onPress={() => updateFollow({ hypoEnabled: true, hypoMin: m })}
                />
              ))}
            </Row>
          </Card>
        </>
      ) : null}

      <Button
        kind="secondary"
        title="Probar: mandame una notificación"
        onPress={async () => {
          if ((await requestPermission()) !== 'granted') {
            Alert.alert('Permiso', 'Primero tenés que permitir las notificaciones.');
            load();
            return;
          }
          await sendTestNotification();
          Alert.alert('Listo', 'En 5 segundos te llega una notificación de prueba.');
        }}
      />
    </Screen>
  );
}
