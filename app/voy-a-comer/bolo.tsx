import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import {
  calculateBolus, formatCarbs, formatGlucose, formatHHMM, formatIsf, formatNumber, glucoseUnitLabel,
  minuteOfDay, parseDecimal, selectSegment, sumMealCarbs, type BolusResult,
} from '../../src/domain';
import { registerMealWithBolus } from '../../src/data/repositories/meals';
import { useApp } from '../../src/features/app/AppContext';
import { useIob } from '../../src/features/app/useIob';
import { mealFlow, useMealFlow } from '../../src/features/bolus/mealFlow';
import { SitePicker } from '../../src/features/insulin/SitePicker';
import { useSites } from '../../src/features/insulin/useSites';
import { SEGMENT_LABELS, siteLabel } from '../../src/i18n/es';
import { afterDoseSaved, afterGlucoseSaved, afterMealSaved } from '../../src/services/notifications/notifications';
import { Banner, Button, Card, Field, Row, Screen, T } from '../../src/ui/components';
import { confirmAsync, showError } from '../../src/ui/confirm';
import { usePalette } from '../../src/ui/theme';

const u = (x: number) => `${formatNumber(x, 2)} U`;

export default function Bolo() {
  const db = useSQLiteContext();
  const { settings, profile, bumpData } = useApp();
  const p = usePalette();
  const flow = useMealFlow();
  const iob = useIob();
  const [edited, setEdited] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const sites = useSites('rapid');
  const [site, setSite] = useState<string | null>(null);
  const [sitePicked, setSitePicked] = useState(false);
  useEffect(() => {
    if (!sitePicked) setSite(sites.suggested);
  }, [sites.suggested, sitePicked]);

  const carbs = sumMealCarbs(flow.items, settings.useNetCarbs);
  const glucoseMgdl = flow.glucose && flow.glucose.kind !== 'none' ? flow.glucose.valueMgdl : null;

  const calc = useMemo(() => {
    if (!profile || iob === null) return null;
    const segment = selectSegment(
      profile.segments,
      minuteOfDay(new Date()),
      flow.mealType === 'colacion' ? 'colacion' : undefined,
    );
    try {
      const result = calculateBolus({
        carbsG: carbs,
        glucoseMgdl,
        iobU: iob,
        icrGPerU: segment.icrGPerU,
        isfMgdlPerU: segment.isfMgdlPerU,
        targetMgdl: profile.targetMgdl,
        penIncrementU: profile.penIncrementU,
        maxBolusU: profile.maxBolusU,
        hypoThresholdMgdl: settings.hypoThreshold,
      });
      return { segment, result, error: null as string | null };
    } catch (e) {
      return { segment, result: null as BolusResult | null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [profile, iob, carbs, glucoseMgdl, flow.mealType, settings.hypoThreshold]);

  if (!profile) return null;
  if (!calc) return <Screen><T>Calculando…</T></Screen>;
  if (!calc.result) {
    return (
      <Screen>
        <Banner kind="danger">{`No se pudo calcular: ${calc.error}`}</Banner>
        <Button title="Revisar mi tratamiento" onPress={() => router.push('/perfil')} />
      </Screen>
    );
  }

  const { segment, result: r } = calc;
  const unit = settings.glucoseUnit;
  const suggested = r.totalRoundedU;
  const finalText = edited ?? String(suggested).replace('.', ',');
  const finalUnits = parseDecimal(finalText);
  const finalTooHigh = finalUnits !== null && finalUnits > profile.maxBolusU;

  async function confirm() {
    if (!calc?.result || !profile) return;
    if (finalUnits === null || finalUnits < 0) {
      Alert.alert('Dosis', 'Escribí cuántas unidades te vas a poner (0 si ninguna).');
      return;
    }
    if (finalUnits > profile.maxBolusU) {
      Alert.alert('Dosis máxima', `No se puede registrar más de ${formatNumber(profile.maxBolusU)} U desde la calculadora.`);
      return;
    }
    const differs = finalUnits !== suggested;
    const ok = await confirmAsync(
      'Confirmar',
      `¿Registrar ${formatNumber(finalUnits, 2)} U de insulina rápida${differs ? ` (la sugerencia era ${formatNumber(suggested, 2)} U)` : ''} ${finalUnits > 0 && site ? ` en ${siteLabel(site).toLowerCase()}` : ''} y la comida de ${formatCarbs(carbs, settings.carbUnit, settings.gramsPerPortion)}?`,
      'Sí, registrar',
    );
    if (!ok) return;
    setSaving(true);
    try {
      const g = flow.glucose;
      const ts = Date.now();
      const ids = await registerMealWithBolus(db, {
        ts,
        mealType: flow.mealType ?? 'colacion',
        items: flow.items,
        totalCarbsG: carbs,
        carbsConfirmed: flow.carbsConfirmed,
        glucose:
          !g || g.kind === 'none' ? null
          : g.kind === 'existing' ? { existingId: g.id }
          : { valueMgdl: g.valueMgdl, context: 'before_meal', confirmed: g.confirmed },
        calculation: {
          profileId: profile.id,
          segmentLabel: calc.segment.label,
          carbsG: carbs,
          glucoseMgdl,
          icrUsed: calc.segment.icrGPerU,
          isfUsed: calc.segment.isfMgdlPerU,
          targetUsed: profile.targetMgdl,
          result: calc.result,
        },
        unitsApplied: finalUnits,
        maxBolusU: profile.maxBolusU,
        rapidInsulinName: profile.rapidInsulinName,
        siteZone: finalUnits > 0 ? site : null,
      });
      if (ids.glucoseId && g && g.kind === 'new') {
        await afterGlucoseSaved(db, { id: ids.glucoseId, ts, valueMgdl: g.valueMgdl }, settings.hypoThreshold);
      }
      if (ids.doseId) await afterDoseSaved(db, { id: ids.doseId, ts, kind: 'rapid' });
      await afterMealSaved(db);
      bumpData();
      mealFlow.reset();
      router.dismissTo('/');
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      {r.status === 'blocked_hypo' ? (
        <Banner kind="danger">
          <T bold>No se sugiere bolo</T>
          <T>{settings.hypoMessage}</T>
        </Banner>
      ) : (
        <Card style={{ alignItems: 'center' }}>
          <T muted>Bolo sugerido</T>
          <T size={56} bold color={r.status === 'blocked_max' ? p.danger : p.text}>{formatNumber(suggested, 2)} U</T>
          <T muted size={14}>Redondeado a {formatNumber(profile.penIncrementU)} U (al más cercano)</T>
        </Card>
      )}

      {r.warnings.filter((w) => w.code !== 'hypo').map((w) => (
        <Banner key={w.code} kind={w.code === 'exceeds_max' ? 'danger' : 'warning'}>{w.message}</Banner>
      ))}

      <Card>
        <T bold size={18}>Cómo se calculó</T>
        <T muted size={14}>
          Franja: {SEGMENT_LABELS[segment.label]}
          {segment.startMinute !== null ? ` (desde las ${formatHHMM(segment.startMinute)})` : ' (elegida a mano)'}
        </T>
        <Line label={`Comida: ${formatNumber(carbs)} g ÷ ${formatNumber(segment.icrGPerU)} g/U`} value={u(r.mealBolusU)} />
        {glucoseMgdl !== null ? (
          <Line
            label={`Corrección: (${formatGlucose(glucoseMgdl, unit)} − ${formatGlucose(profile.targetMgdl, unit)}) ÷ ${formatIsf(segment.isfMgdlPerU, unit)}`}
            value={u(r.correctionRawU)}
          />
        ) : (
          <Line label="Corrección: sin glucemia" value="—" />
        )}
        <Line label="Insulina activa ahora" value={u(iob ?? 0)} />
        <Line label="Descontado de la corrección por insulina activa" value={`− ${u(r.iobUsedU)}`} />
        <Line label="Corrección aplicada" value={u(r.correctionAppliedU)} />
        <Line label="Total sin redondear" value={u(r.totalRawU)} bold />
        <T muted size={12}>Objetivo {formatGlucose(profile.targetMgdl, unit)} {glucoseUnitLabel(unit)} · Dosis máxima {formatNumber(profile.maxBolusU)} U</T>
      </Card>

      {r.canConfirm ? (
        <>
          <Field
            label="Unidades que te vas a poner"
            hint="La app sugiere, vos decidís. Si te ponés otra dosis, cambiala acá."
            value={finalText}
            onChangeText={setEdited}
            keyboardType="decimal-pad"
          />
          {finalTooHigh ? <Banner kind="danger">{`Supera tu dosis máxima de ${formatNumber(profile.maxBolusU)} U.`}</Banner> : null}
          {finalUnits !== null && finalUnits > 0 ? (
            <SitePicker
              areas={sites.areas}
              history={sites.history}
              value={site}
              suggested={sites.suggested}
              onChange={(c) => {
                setSite(c);
                setSitePicked(true);
              }}
            />
          ) : null}
          <Button big title="Confirmar y registrar" onPress={confirm} disabled={saving || finalTooHigh} />
        </>
      ) : (
        <Button
          kind="secondary"
          title={r.status === 'blocked_hypo' ? 'Cargar nueva medición' : 'Revisar los datos'}
          onPress={() => router.back()}
        />
      )}
      <Button kind="secondary" title="Cancelar" onPress={() => { mealFlow.reset(); router.dismissTo('/'); }} />
    </Screen>
  );
}

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <Row gap={8}>
      <View style={{ flex: 1 }}><T size={15} bold={bold}>{label}</T></View>
      <T size={15} bold={bold}>{value}</T>
    </Row>
  );
}
