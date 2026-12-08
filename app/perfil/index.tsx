import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import {
  ALL_SEGMENTS, MGDL_PER_MMOL, formatHHMM, icrFromUnitsAndGrams, formatNumber, glucoseForInput, glucoseUnitLabel,
  isfToMgdl, parseDecimal, parseHHMM, toMgdl, type IobModel, type SegmentLabel, type TherapyProfile,
} from '../../src/domain';
import { saveProfile, validateProfile } from '../../src/data/repositories/profile';
import { useApp } from '../../src/features/app/AppContext';
import { SEGMENT_LABELS } from '../../src/i18n/es';
import { HELP, RATIO_HELP, SENSITIVITY_HELP } from '../../src/i18n/help';
import { Banner, Button, Card, Chip, Field, HelpBox, LabelWithHelp, Row, Screen, T } from '../../src/ui/components';
import { confirmAsync, showError } from '../../src/ui/confirm';

/** Horarios de arranque propuestos (no son valores médicos; se pueden cambiar). */
const DEFAULT_STARTS: Record<SegmentLabel, string> = {
  desayuno: '06:00', almuerzo: '11:00', merienda: '16:00', cena: '19:30', noche: '23:00', colacion: '',
};

interface SegForm { start: string; icr: string; isf: string }

export default function Perfil() {
  const db = useSQLiteContext();
  const { profile, settings, reload } = useApp();
  const unit = settings.glucoseUnit;
  const g = (mg?: number) => (mg === undefined ? '' : glucoseForInput(mg, unit));
  const n = (x?: number) => (x === undefined ? '' : formatNumber(x, 2));
  const isfShow = (mg: number) => formatNumber(unit === 'mg_dl' ? mg : mg / MGDL_PER_MMOL, 1);

  const [target, setTarget] = useState(g(profile?.targetMgdl));
  const [low, setLow] = useState(g(profile?.rangeLowMgdl ?? 70));
  const [high, setHigh] = useState(g(profile?.rangeHighMgdl ?? 180));
  const [hours, setHours] = useState(profile ? formatNumber(profile.insulinDurationMin / 60, 2) : '');
  const [model, setModel] = useState<IobModel>(profile?.iobModel ?? 'exponential');
  const [peak, setPeak] = useState(String(profile?.iobPeakMin ?? 75));
  const [pen, setPen] = useState<number | null>(profile?.penIncrementU ?? null);
  const [max, setMax] = useState(n(profile?.maxBolusU));
  const [rapid, setRapid] = useState(profile?.rapidInsulinName ?? '');
  const [basal, setBasal] = useState(profile?.basalInsulinName ?? '');
  const [segs, setSegs] = useState<Record<SegmentLabel, SegForm>>(() => {
    const out = {} as Record<SegmentLabel, SegForm>;
    for (const label of ALL_SEGMENTS) {
      const s = profile?.segments.find((x) => x.label === label);
      out[label] = {
        start: s?.startMinute != null ? formatHHMM(s.startMinute) : DEFAULT_STARTS[label],
        icr: s ? formatNumber(s.icrGPerU, 2) : '',
        isf: s ? isfShow(s.isfMgdlPerU) : '',
      };
    }
    return out;
  });
  const [saving, setSaving] = useState(false);

  const setSeg = (label: SegmentLabel, patch: Partial<SegForm>) =>
    setSegs((s) => ({ ...s, [label]: { ...s[label], ...patch } }));

  function build(): TherapyProfile | string {
    const num = (txt: string, what: string) => {
      const v = parseDecimal(txt);
      if (v === null) throw new Error(`Falta o está mal: ${what}`);
      return v;
    };
    try {
      if (pen === null) return 'Elegí de cuánto es tu lapicera (0,5 o 1 unidad).';
      const segments = [];
      for (const label of ALL_SEGMENTS) {
        const f = segs[label];
        const name = SEGMENT_LABELS[label];
        let startMinute: number | null = null;
        if (label !== 'colacion') {
          startMinute = parseHHMM(f.start);
          if (startMinute === null) return `${name}: la hora tiene que ser tipo 07:30`;
        }
        segments.push({
          label,
          startMinute,
          icrGPerU: num(f.icr, `ratio de ${name}`),
          isfMgdlPerU: isfToMgdl(num(f.isf, `sensibilidad de ${name}`), unit),
        });
      }
      return {
        targetMgdl: toMgdl(num(target, 'objetivo'), unit),
        rangeLowMgdl: toMgdl(num(low, 'rango mínimo'), unit),
        rangeHighMgdl: toMgdl(num(high, 'rango máximo'), unit),
        insulinDurationMin: Math.round(num(hours, 'duración de la insulina') * 60),
        iobModel: model,
        iobPeakMin: Math.round(num(peak, 'pico de acción')),
        rapidInsulinName: rapid.trim(),
        basalInsulinName: basal.trim(),
        penIncrementU: pen,
        maxBolusU: num(max, 'dosis máxima'),
        segments,
      };
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  async function save() {
    const p = build();
    if (typeof p === 'string') {
      Alert.alert('Revisá los datos', p);
      return;
    }
    const v = validateProfile(p);
    if (v.level === 'reject') {
      Alert.alert('Revisá los datos', v.message ?? '');
      return;
    }
    if (v.level === 'confirm' && !(await confirmAsync('¿Es correcto?', v.message ?? ''))) return;
    setSaving(true);
    try {
      const first = !profile;
      await saveProfile(db, p);
      await reload();
      if (first) router.replace('/');
      else router.back();
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  const gl = glucoseUnitLabel(unit);
  return (
    <Screen>
      <Banner kind="info">
        Cargá estos valores tal como te los indicó tu médico. La app no sugiere valores médicos. Cada vez que guardás se crea una versión nueva y la anterior queda en el historial.
      </Banner>

      <Card>
        <T bold size={18}>Glucemia</T>
        <Field label={`Objetivo (${gl})`} help={HELP.target(gl)} value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
        <LabelWithHelp label="Rango" help={HELP.range} />
        <Row>
          <View style={{ flex: 1 }}><Field label={`Rango mínimo (${gl})`} value={low} onChangeText={setLow} keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label={`Rango máximo (${gl})`} value={high} onChangeText={setHigh} keyboardType="decimal-pad" /></View>
        </Row>
      </Card>

      <Card>
        <T bold size={18}>Insulina</T>
        <Field label="Insulina rápida (nombre)" help={HELP.rapidName} value={rapid} onChangeText={setRapid} placeholder="Ej.: Lispro" />
        <Field label="Insulina basal (nombre)" help={HELP.basalName} value={basal} onChangeText={setBasal} placeholder="Ej.: Glargina" />
        <Field label="Duración de la insulina activa (horas)" help={HELP.duration} value={hours} onChangeText={setHours} keyboardType="decimal-pad" />
        <LabelWithHelp label="Cómo baja la insulina activa" help={HELP.model} />
        <Row wrap>
          <Chip label="Curva (con pico)" selected={model === 'exponential'} onPress={() => setModel('exponential')} />
          <Chip label="Lineal" selected={model === 'linear'} onPress={() => setModel('linear')} />
        </Row>
        {model === 'exponential' ? (
          <Field label="Pico de acción (minutos)" hint="75 es el habitual para análogos rápidos (lispro, aspart). Cambialo si tu médico te indicó otro." value={peak} onChangeText={setPeak} keyboardType="number-pad" />
        ) : null}
        <LabelWithHelp label="Tu lapicera marca de a" help={HELP.pen} />
        <Row>
          <Chip label="0,5 unidad" selected={pen === 0.5} onPress={() => setPen(0.5)} />
          <Chip label="1 unidad" selected={pen === 1} onPress={() => setPen(1)} />
        </Row>
        <Field label="Dosis máxima de un bolo (U)" help={HELP.maxBolus} value={max} onChangeText={setMax} keyboardType="decimal-pad" />
      </Card>

      <Card>
        <T bold size={18}>Por franja horaria</T>
        <LabelWithHelp
          label="Ratio: ¿cuántos gramos de carbos cubre 1 unidad?"
          help={<>{RATIO_HELP.map((t) => <T key={t} size={15}>{t}</T>)}</>}
        />
        <RatioConverter />
        <LabelWithHelp
          label={`Sensibilidad: ¿cuánto te baja (${gl}) 1 unidad?`}
          help={<>{SENSITIVITY_HELP(gl).map((t) => <T key={t} size={15}>{t}</T>)}</>}
        />
        <LabelWithHelp label="Desde: ¿a qué hora empieza cada comida?" help={HELP.start} />
        {ALL_SEGMENTS.map((label) => (
          <View key={label} style={{ gap: 6, paddingVertical: 6 }}>
            {label === 'colacion'
              ? <LabelWithHelp bold muted={false} size={16} label={`${SEGMENT_LABELS[label]} (sin horario)`} help={HELP.colacion} />
              : <T bold>{SEGMENT_LABELS[label]}</T>}
            <Row>
              {label !== 'colacion' ? (
                <View style={{ flex: 1 }}><Field label="Desde" value={segs[label].start} onChangeText={(t) => setSeg(label, { start: t })} placeholder="HH:MM" keyboardType="numbers-and-punctuation" /></View>
              ) : null}
              <View style={{ flex: 1 }}><Field label="Ratio (g por 1 U)" value={segs[label].icr} onChangeText={(t) => setSeg(label, { icr: t })} keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><Field label={`Sensib. (${gl} por 1 U)`} value={segs[label].isf} onChangeText={(t) => setSeg(label, { isf: t })} keyboardType="decimal-pad" /></View>
            </Row>
          </View>
        ))}
      </Card>

      <Button big title="Guardar" onPress={save} disabled={saving} />
    </Screen>
  );
}

/** Cuenta para pasar "X unidades cada Y gramos" al ratio que pide la app. */
function RatioConverter() {
  const { settings } = useApp();
  const [open, setOpen] = useState(false);
  const [units, setUnits] = useState('');
  const [grams, setGrams] = useState('');
  const u = parseDecimal(units);
  const g = parseDecimal(grams);
  const icr = u !== null && g !== null ? icrFromUnitsAndGrams(u, g) : null;
  if (!open) {
    return <Button kind="secondary" title="Me lo dieron al revés: hacer la cuenta" onPress={() => setOpen(true)} />;
  }
  return (
    <HelpBox>
      <T bold>¿Qué te indicó tu médico?</T>
      <Row>
        <View style={{ flex: 1 }}><Field label="Unidades" value={units} onChangeText={setUnits} keyboardType="decimal-pad" placeholder="1,5" /></View>
        <T>cada</T>
        <View style={{ flex: 1 }}><Field label="Gramos de carbos" value={grams} onChangeText={setGrams} keyboardType="decimal-pad" placeholder={String(settings.gramsPerPortion)} /></View>
      </Row>
      <T muted size={13}>Si te lo dieron por porción, 1 porción = {settings.gramsPerPortion} g.</T>
      {icr !== null ? (
        <T bold size={18}>Tu ratio es {formatNumber(icr, 1)}: poné {formatNumber(icr, 1)} en el casillero "Ratio".</T>
      ) : (
        <T muted size={14}>Completá los dos números y te digo qué poner.</T>
      )}
      <Button kind="secondary" title="Cerrar" onPress={() => setOpen(false)} />
    </HelpBox>
  );
}
