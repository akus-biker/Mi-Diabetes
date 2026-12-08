import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import {
  formatCarbs, formatHHMM, formatNumber, glucoseForInput, glucoseUnitLabel, gramsToPortions, minuteOfDay,
  parseDecimal, parseHHMM, portionsToGrams, validateDoseUnits, validateMealCarbs,
  type GlucoseContext, type InsulinKind, type SegmentLabel,
} from '../../src/domain';
import {
  deleteGlucoseReading, getGlucoseReading, updateGlucoseReading,
} from '../../src/data/repositories/glucose';
import {
  deleteInsulinDose, getInsulinDose, updateInsulinDose, type DosePurpose,
} from '../../src/data/repositories/insulin';
import { deleteMeal, getMeal, updateMeal, type MealDetail } from '../../src/data/repositories/meals';
import { useApp } from '../../src/features/app/AppContext';
import { readGlucose } from '../../src/features/glucose/glucoseInput';
import { dayLabel, shiftDays, withTimeOfDay } from '../../src/features/history/time';
import { SitePicker } from '../../src/features/insulin/SitePicker';
import { useSites } from '../../src/features/insulin/useSites';
import { CONTEXT_LABELS, KIND_LABELS, MEAL_TYPES, SEGMENT_LABELS } from '../../src/i18n/es';
import { afterRecordChanged } from '../../src/services/notifications/notifications';
import { Banner, Button, Card, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { confirmAsync, showError } from '../../src/ui/confirm';

type Tipo = 'glucose' | 'meal' | 'dose';
const CONTEXTS = Object.keys(CONTEXT_LABELS) as GlucoseContext[];
const PURPOSES: { value: Exclude<DosePurpose, 'basal'>; label: string }[] = [
  { value: 'correction', label: 'Corrección' },
  { value: 'meal', label: 'Comida' },
  { value: 'meal_and_correction', label: 'Comida + corrección' },
];

/** Corregir o borrar un registro (glucemia, comida o insulina). */
export default function EditarRegistro() {
  const { tipo, id } = useLocalSearchParams<{ tipo: Tipo; id: string }>();
  if (tipo === 'glucose') return <EditGlucose id={id} />;
  if (tipo === 'dose') return <EditDose id={id} />;
  if (tipo === 'meal') return <EditMeal id={id} />;
  return <Screen><T>No encontré ese registro.</T></Screen>;
}

/** Día (con flechas) + hora. Devuelve el momento elegido. */
function WhenEditor({ ts, onChange }: { ts: number; onChange: (ts: number) => void }) {
  const [time, setTime] = useState(formatHHMM(minuteOfDay(new Date(ts))));
  useEffect(() => setTime(formatHHMM(minuteOfDay(new Date(ts)))), [ts]);
  const tomorrowIsFuture = shiftDays(ts, 1) > Date.now();
  return (
    <View style={{ gap: 6 }}>
      <T muted size={14}>¿Cuándo?</T>
      <Row gap={8}>
        <Button kind="secondary" title="◀" onPress={() => onChange(shiftDays(ts, -1))} accessibilityHint="Día anterior" />
        <View style={{ flex: 1 }}><T bold center>{dayLabel(ts)}</T></View>
        <Button kind="secondary" title="▶" disabled={tomorrowIsFuture} onPress={() => onChange(shiftDays(ts, 1))} accessibilityHint="Día siguiente" />
      </Row>
      <Field
        label="Hora"
        value={time}
        onChangeText={(t) => {
          setTime(t);
          const m = parseHHMM(t);
          if (m !== null) onChange(withTimeOfDay(ts, m));
        }}
        placeholder="HH:MM"
        keyboardType="numbers-and-punctuation"
      />
    </View>
  );
}

function useDone(kind: Tipo, id: string) {
  const db = useSQLiteContext();
  const { bumpData } = useApp();
  return async (deleted: boolean) => {
    await afterRecordChanged(db, { kind, id, deleted });
    bumpData();
    router.back();
  };
}

async function askDelete(what: string) {
  return confirmAsync('Borrar', `¿Borrar ${what}? No se puede deshacer.`, 'Sí, borrar');
}

function Missing() {
  return (
    <Screen>
      <T>Este registro ya no existe (quizás lo borraste).</T>
      <Button kind="secondary" title="Volver" onPress={() => router.back()} />
    </Screen>
  );
}

function EditGlucose({ id }: { id: string }) {
  const db = useSQLiteContext();
  const { settings } = useApp();
  const done = useDone('glucose', id);
  const unit = settings.glucoseUnit;
  const [loaded, setLoaded] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [ts, setTs] = useState(Date.now());
  const [context, setContext] = useState<GlucoseContext>('other');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getGlucoseReading(db, id).then((r) => {
      setLoaded(!!r);
      if (!r) return;
      setText(glucoseForInput(r.valueMgdl, unit));
      setTs(r.ts);
      setContext(r.context);
      setNote(r.note ?? '');
    });
  }, [db, id, unit]);

  if (loaded === null) return null;
  if (!loaded) return <Missing />;

  async function save() {
    const g = await readGlucose(text, unit);
    if (!g) return;
    setSaving(true);
    try {
      await updateGlucoseReading(db, id, { ts, valueMgdl: g.mgdl, context, note: note.trim() || null, confirmed: g.confirmed });
      await done(false);
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!(await askDelete('esta glucemia'))) return;
    await deleteGlucoseReading(db, id);
    await done(true);
  }

  return (
    <Screen>
      <Field big value={text} onChangeText={setText} keyboardType="decimal-pad" accessibilityLabel={`Glucemia en ${glucoseUnitLabel(unit)}`} />
      <T muted center>{glucoseUnitLabel(unit)}</T>
      <WhenEditor ts={ts} onChange={setTs} />
      <T muted size={14}>Momento</T>
      <Row wrap>
        {CONTEXTS.map((c) => <Chip key={c} label={CONTEXT_LABELS[c]} selected={c === context} onPress={() => setContext(c)} />)}
      </Row>
      <Field label="Nota (opcional)" value={note} onChangeText={setNote} />
      <Button big title="Guardar cambios" onPress={save} disabled={saving} />
      <Button kind="danger" title="Borrar esta glucemia" onPress={remove} disabled={saving} />
    </Screen>
  );
}

function EditDose({ id }: { id: string }) {
  const db = useSQLiteContext();
  const done = useDone('dose', id);
  const [loaded, setLoaded] = useState<boolean | null>(null);
  const [kind, setKind] = useState<InsulinKind>('rapid');
  const [text, setText] = useState('');
  const [ts, setTs] = useState(Date.now());
  const [purpose, setPurpose] = useState<Exclude<DosePurpose, 'basal'>>('correction');
  const [site, setSite] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [fromCalc, setFromCalc] = useState(false);
  const [orig, setOrig] = useState<{ ts: number; site: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const sites = useSites(kind);

  useEffect(() => {
    getInsulinDose(db, id).then((d) => {
      setLoaded(!!d);
      if (!d) return;
      setKind(d.kind);
      setText(formatNumber(d.units, 2));
      setTs(d.ts);
      if (d.purpose !== 'basal') setPurpose(d.purpose as Exclude<DosePurpose, 'basal'>);
      setSite(d.siteZone);
      setNote(d.note ?? '');
      setFromCalc(d.fromCalculator);
      setOrig({ ts: d.ts, site: d.siteZone });
    });
  }, [db, id]);

  if (loaded === null) return null;
  if (!loaded) return <Missing />;

  async function save() {
    const units = parseDecimal(text);
    const v = units === null ? null : validateDoseUnits(units);
    if (units === null || !v || v.level === 'reject') {
      Alert.alert('Dosis', v?.message ?? 'Escribí cuántas unidades te pusiste.');
      return;
    }
    setSaving(true);
    try {
      await updateInsulinDose(db, id, {
        ts, units, purpose: kind === 'rapid' ? purpose : undefined, siteZone: site, note: note.trim() || null,
      });
      await done(false);
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!(await askDelete(`esta dosis de ${KIND_LABELS[kind].toLowerCase()}`))) return;
    await deleteInsulinDose(db, id);
    await done(true);
  }

  return (
    <Screen>
      <T bold size={18}>Insulina {KIND_LABELS[kind].toLowerCase()}</T>
      {fromCalc ? (
        <Banner kind="info">Esta dosis se registró desde "Voy a comer". Si la corregís, cambia tu insulina activa; el cálculo que hizo la app en ese momento queda guardado como estaba.</Banner>
      ) : null}
      <Field big value={text} onChangeText={setText} keyboardType="decimal-pad" accessibilityLabel="Unidades de insulina" />
      <T muted center>unidades</T>
      <WhenEditor ts={ts} onChange={setTs} />
      {kind === 'rapid' ? (
        <>
          <T muted size={14}>¿Para qué?</T>
          <Row wrap>
            {PURPOSES.map((x) => <Chip key={x.value} label={x.label} selected={purpose === x.value} onPress={() => setPurpose(x.value)} />)}
          </Row>
        </>
      ) : null}
      <Button big title="Guardar cambios" onPress={save} disabled={saving} />
      <SitePicker
        areas={sites.areas}
        history={sites.history.filter((h) => !orig || h.ts !== orig.ts || h.site !== orig.site)}
        value={site}
        suggested={null}
        onChange={setSite}
      />
      <Field label="Nota (opcional)" value={note} onChangeText={setNote} />
      <Button big title="Guardar cambios" onPress={save} disabled={saving} />
      <Button kind="danger" title="Borrar esta dosis" onPress={remove} disabled={saving} />
      <T muted size={13}>Para cambiar de rápida a basal (o al revés), borrala y cargala de nuevo.</T>
    </Screen>
  );
}

function EditMeal({ id }: { id: string }) {
  const db = useSQLiteContext();
  const { settings } = useApp();
  const done = useDone('meal', id);
  const portions = settings.carbUnit === 'portions';
  const gpp = settings.gramsPerPortion;
  const [meal, setMeal] = useState<MealDetail | null | undefined>(undefined);
  const [text, setText] = useState('');
  const [ts, setTs] = useState(Date.now());
  const [mealType, setMealType] = useState<SegmentLabel>('almuerzo');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getMeal(db, id).then((m) => {
      setMeal(m);
      if (!m) return;
      setText(formatNumber(portions ? gramsToPortions(m.totalCarbsG, gpp) : m.totalCarbsG, 1));
      setTs(m.ts);
      setMealType(m.mealType);
      setNote(m.note ?? '');
    });
  }, [db, id, portions, gpp]);

  if (meal === undefined) return null;
  if (meal === null) return <Missing />;
  const m = meal;

  async function save() {
    const n = parseDecimal(text);
    if (n === null) {
      Alert.alert('Carbohidratos', 'Escribí el total de carbohidratos.');
      return;
    }
    const grams = portions ? portionsToGrams(n, gpp) : n;
    const v = validateMealCarbs(grams);
    if (v.level === 'reject') {
      Alert.alert('Carbohidratos', v.message ?? '');
      return;
    }
    const confirmed = v.level === 'confirm' ? await confirmAsync('Revisá', v.message ?? '') : false;
    if (v.level === 'confirm' && !confirmed) return;
    setSaving(true);
    try {
      await updateMeal(db, id, { ts, mealType, totalCarbsG: grams, note: note.trim() || null, carbsConfirmed: confirmed });
      await done(false);
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  function remove() {
    const finish = async (alsoDose: boolean) => {
      await deleteMeal(db, id, alsoDose);
      if (alsoDose && m.linkedDose) await afterRecordChanged(db, { kind: 'dose', id: m.linkedDose.id, deleted: true });
      await done(true);
    };
    if (!m.linkedDose) {
      askDelete('esta comida').then((ok) => { if (ok) finish(false); });
      return;
    }
    Alert.alert(
      'Borrar comida',
      `Con esta comida registraste ${formatNumber(m.linkedDose.units, 1)} U de insulina. ¿Qué querés borrar?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Solo la comida', onPress: () => finish(false) },
        { text: 'Comida e insulina', style: 'destructive', onPress: () => finish(true) },
      ],
      { cancelable: true },
    );
  }

  return (
    <Screen>
      <Field big value={text} onChangeText={setText} keyboardType="decimal-pad" accessibilityLabel="Total de carbohidratos" />
      <T muted center>{portions ? `porciones (1 porción = ${gpp} g)` : 'gramos de carbohidratos'}</T>
      {m.items.length > 0 ? (
        <Card>
          <T muted size={14}>Lo que cargaste</T>
          {m.items.map((it, i) => (
            <T key={i} size={15}>• {it.name}{it.grams ? ` (${formatNumber(it.grams, 0)} g)` : ''}: {formatCarbs(it.carbsG, settings.carbUnit, gpp)}</T>
          ))}
          <T muted size={13}>Si te equivocaste en algo, corregí el total de arriba.</T>
        </Card>
      ) : null}
      {m.linkedDose ? (
        <Banner kind="info">
          Con esta comida te pusiste {formatNumber(m.linkedDose.units, 1)} U. Cambiar los carbos no cambia esa dosis: si también estaba mal, corregila desde el historial.
        </Banner>
      ) : null}
      <WhenEditor ts={ts} onChange={setTs} />
      <T muted size={14}>Comida</T>
      <Row wrap>
        {MEAL_TYPES.map((t) => <Chip key={t} label={SEGMENT_LABELS[t]} selected={t === mealType} onPress={() => setMealType(t)} />)}
      </Row>
      <Field label="Nota (opcional)" value={note} onChangeText={setNote} />
      <Button big title="Guardar cambios" onPress={save} disabled={saving} />
      <Button kind="danger" title="Borrar esta comida" onPress={remove} disabled={saving} />
    </Screen>
  );
}
