import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  A1C_WINDOW_DAYS, averageByContext, bucketReadings, computeGlucoseStats, estimateA1c, formatCarbs,
  formatGlucose, formatNumber, getPeriod, glucoseUnitLabel, summarizeCarbs, summarizeInsulin,
  type A1cEstimate, type PeriodKind, type StatsLimits,
} from '../../src/domain';
import { loadReportData, type ReportData } from '../../src/data/repositories/reports';
import { useApp } from '../../src/features/app/AppContext';
import { GlucoseRangeChart, RangeBar } from '../../src/features/reports/charts';
import { CONTEXT_LABELS } from '../../src/i18n/es';
import { Button, Card, Chip, Row, Screen, T } from '../../src/ui/components';
import { usePalette } from '../../src/ui/theme';

const DAY = 24 * 3600_000;
const KIND_LABELS: Record<PeriodKind, string> = { week: 'Semana', month: 'Mes', year: 'Año' };

export default function Reportes() {
  const db = useSQLiteContext();
  const { settings, profile, dataVersion } = useApp();
  const p = usePalette();
  const [kind, setKind] = useState<PeriodKind>('week');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<ReportData | null>(null);
  const [a1c, setA1c] = useState<A1cEstimate | null>(null);

  const period = useMemo(() => getPeriod(kind, offset), [kind, offset]);
  const unit = settings.glucoseUnit;
  const limits: StatsLimits = {
    hypo: settings.hypoThreshold,
    hyper: settings.hyperThreshold,
    low: profile?.rangeLowMgdl ?? 70,
    high: profile?.rangeHighMgdl ?? 180,
  };

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const end = Math.min(period.to, Date.now() + 1);
      Promise.all([
        loadReportData(db, period.from, period.to),
        loadReportData(db, end - A1C_WINDOW_DAYS * DAY, end),
      ]).then(([d, last90]) => {
        if (!alive) return;
        setData(d);
        setA1c(estimateA1c(last90.readings));
      });
      return () => {
        alive = false;
      };
    }, [db, period, dataVersion]),
  );

  const stats = data ? computeGlucoseStats(data.readings, limits) : null;
  const buckets = data ? bucketReadings(data.readings, period.bucketKeys, period.bucketBy) : [];
  const byContext = data ? averageByContext(data.readings) : [];
  const insulin = data ? summarizeInsulin(data.doses) : null;
  const carbs = data ? summarizeCarbs(data.meals) : null;
  const g = (v: number) => formatGlucose(v, unit);
  const uLabel = glucoseUnitLabel(unit);

  return (
    <Screen>
      <Row gap={8}>
        {(['week', 'month', 'year'] as const).map((k) => (
          <Chip key={k} label={KIND_LABELS[k]} selected={kind === k} onPress={() => { setKind(k); setOffset(0); }} />
        ))}
      </Row>
      <Row gap={8}>
        <View style={{ width: 56 }}><Button kind="secondary" title="‹" onPress={() => setOffset((o) => o + 1)} accessibilityHint="Período anterior" /></View>
        <View style={{ flex: 1 }}><T bold center size={18}>{period.label}</T></View>
        <View style={{ width: 56 }}>
          <Button kind="secondary" title="›" disabled={offset === 0} onPress={() => setOffset((o) => Math.max(0, o - 1))} accessibilityHint="Período siguiente" />
        </View>
      </Row>

      {!stats ? (
        <Card><T muted>No hay glucemias en este período.</T></Card>
      ) : (
        <>
          <Row gap={12}>
            <Card style={{ flex: 1 }}>
              <T muted size={14}>Promedio</T>
              <Row gap={4}><T size={32} bold>{g(stats.mean)}</T><T muted size={14}>{uLabel}</T></Row>
              <T muted size={13}>{stats.count} mediciones · {stats.daysWithData} días</T>
            </Card>
            <Card style={{ flex: 1 }}>
              <T muted size={14}>En rango</T>
              <T size={32} bold color={p.ok}>{stats.pctInRange}%</T>
              <T muted size={13}>{g(limits.low)}–{g(limits.high)} {uLabel}</T>
            </Card>
          </Row>

          <Card>
            <T bold>Mediciones en tu rango</T>
            <RangeBar low={stats.pctLow} inRange={stats.pctInRange} high={stats.pctHigh} />
            <Row gap={14} wrap>
              <T size={14} color={p.danger}>■ Abajo {stats.pctLow}%</T>
              <T size={14} color={p.ok}>■ En rango {stats.pctInRange}%</T>
              <T size={14} color={p.warning}>■ Arriba {stats.pctHigh}%</T>
            </Row>
            <T muted size={13}>
              Hipos (menos de {g(limits.hypo)}): {stats.hypoCount} · Hipers (más de {g(limits.hyper)}): {stats.hyperCount}
            </T>
            <T muted size={12}>
              Es el % de tus mediciones con el medidor, no del día entero (eso solo lo da un sensor continuo).
            </T>
          </Card>

          <Card>
            <T bold>{period.bucketBy === 'day' ? 'Glucemia de cada día' : 'Glucemia de cada mes'}</T>
            <GlucoseRangeChart buckets={buckets} limits={limits} unit={unit} />
            <T muted size={12}>El punto es el promedio; la línea va del valor más bajo al más alto. La franja verde es tu rango.</T>
          </Card>

          <Card>
            <T bold>Variabilidad</T>
            <T>Mínimo {g(stats.min)} · Máximo {g(stats.max)} {uLabel}</T>
            <T>Desvío {g(stats.sd)} {uLabel} · Coeficiente de variación {stats.cv}%</T>
            <T muted size={12}>
              El coeficiente de variación mide cuánto suben y bajan tus valores. Por debajo de 36% se considera estable.
            </T>
          </Card>

          {byContext.length > 0 ? (
            <Card>
              <T bold>Promedio según el momento</T>
              {byContext.map((c) => (
                <Row key={c.context} gap={8}>
                  <View style={{ flex: 1 }}><T>{CONTEXT_LABELS[c.context]}</T></View>
                  <T bold>{g(c.mean)}</T>
                  <T muted size={13}>({c.count})</T>
                </Row>
              ))}
            </Card>
          ) : null}
        </>
      )}

      <Card>
        <T bold>Hemoglobina glicosilada estimada</T>
        {a1c && a1c.value !== null ? (
          <>
            <T size={32} bold>{formatNumber(a1c.value, 1)}%</T>
            <T muted size={13}>
              Con tu promedio de {g(a1c.meanMgdl)} {uLabel} en los últimos {Math.min(a1c.spanDays, A1C_WINDOW_DAYS)} días ({a1c.count} mediciones).
            </T>
          </>
        ) : (
          <T muted>{a1c && a1c.value === null ? a1c.reason : '…'}</T>
        )}
        <T muted size={12}>
          Es una aproximación con la fórmula ADAG a partir de tus mediciones. No reemplaza el análisis de laboratorio.
        </T>
      </Card>

      {insulin && (insulin.daysWithDoses > 0 || (carbs && carbs.mealCount > 0)) ? (
        <Card>
          <T bold>Insulina y comidas</T>
          {insulin.daysWithDoses > 0 ? (
            <>
              <T>Rápida: {formatNumber(insulin.rapidTotalU)} U en total · {formatNumber(insulin.rapidPerDayU)} U por día</T>
              <T>Basal: {formatNumber(insulin.basalTotalU)} U en total · {formatNumber(insulin.basalPerDayU)} U por día</T>
              <T>
                Correcciones: {insulin.correctionCount}
                {insulin.correctionCount > 0 ? ` (unas ${formatNumber(insulin.correctionU)} U)` : ''}
              </T>
            </>
          ) : null}
          {carbs && carbs.mealCount > 0 ? (
            <T>
              Carbohidratos: {formatCarbs(carbs.perDayG, settings.carbUnit, settings.gramsPerPortion)} por día · {carbs.mealCount} comidas
            </T>
          ) : null}
          <T muted size={12}>Los promedios por día cuentan solo los días en que registraste algo.</T>
        </Card>
      ) : null}

      <Button icon="file-pdf-box" title="PDF para el médico" onPress={() => router.push('/reportes/pdf')} />
    </Screen>
  );
}
