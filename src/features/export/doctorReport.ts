import {
  averageByContext, bucketReadings, buildLogbook, computeGlucoseStats, formatCarbs, formatDayKey,
  formatGlucose, formatIsf, formatNumber, glucoseUnitLabel, summarizeCarbs, summarizeInsulin,
  type A1cEstimate, type CarbUnit, type GlucoseUnit, type StatsLimits, type TherapyProfile,
} from '../../domain';
import type { ReportData } from '../../data/repositories/reports';
import { CONTEXT_LABELS, SEGMENT_LABELS } from '../../i18n/es';

/**
 * Arma el HTML del informe para el médico (después se convierte a PDF con expo-print).
 * Es una función pura: no toca la base ni el celular, así se puede testear.
 */

export interface DoctorReportInput {
  data: ReportData;
  /** Período, ej. "09/11/2026 al 08/12/2026". */
  rangeLabel: string;
  /** Claves 'AAAA-MM-DD' de todos los días del período (para el gráfico). */
  dayKeys: string[];
  generatedAt: number;
  patientName?: string;
  unit: GlucoseUnit;
  carbUnit: CarbUnit;
  gramsPerPortion: number;
  limits: StatsLimits;
  profile: TherapyProfile | null;
  a1c: A1cEstimate;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const COLORS = { low: '#C62828', ok: '#2E7D32', high: '#B26A00', muted: '#5B6470', band: '#E8F5E9' };

function colorFor(v: number, l: StatsLimits) {
  if (v < l.low) return COLORS.low;
  if (v > l.high) return COLORS.high;
  return COLORS.ok;
}

function chartSvg(input: DoctorReportInput): string {
  const { limits: l, unit } = input;
  const buckets = bucketReadings(input.data.readings, input.dayKeys, 'day');
  const W = 700;
  const H = 200;
  const left = 36;
  const bottomPad = 18;
  const plotH = H - bottomPad - 6;
  const maxV = Math.max(...buckets.map((b) => b.max ?? 0), l.high + 40);
  const top = Math.min(450, Math.ceil(Math.max(250, maxV) / 50) * 50);
  const lo = 40;
  const y = (v: number) => 6 + plotH - ((Math.max(lo, Math.min(top, v)) - lo) / (top - lo)) * plotH;
  const step = (W - left - 6) / Math.max(1, buckets.length);
  const x = (i: number) => left + step * i + step / 2;
  const parts: string[] = [];
  parts.push(`<rect x="${left}" y="${y(l.high)}" width="${W - left - 6}" height="${y(l.low) - y(l.high)}" fill="${COLORS.band}"/>`);
  for (const v of [l.low, l.high, top]) {
    parts.push(`<line x1="${left}" x2="${W - 6}" y1="${y(v)}" y2="${y(v)}" stroke="#D5DAE0" stroke-width="1"/>`);
    parts.push(`<text x="${left - 4}" y="${y(v) + 4}" font-size="10" text-anchor="end" fill="${COLORS.muted}">${formatGlucose(v, unit)}</text>`);
  }
  const every = buckets.length > 31 ? 7 : buckets.length > 14 ? 3 : 1;
  buckets.forEach((b, i) => {
    if (i % every === 0) {
      parts.push(`<text x="${x(i)}" y="${H - 4}" font-size="9" text-anchor="middle" fill="${COLORS.muted}">${+b.key.slice(8, 10)}/${+b.key.slice(5, 7)}</text>`);
    }
    if (b.mean === null || b.min === null || b.max === null) return;
    parts.push(`<line x1="${x(i)}" x2="${x(i)}" y1="${y(b.max)}" y2="${y(b.min)}" stroke="#9AA4AF" stroke-width="2"/>`);
    parts.push(`<circle cx="${x(i)}" cy="${y(b.mean)}" r="${step > 12 ? 4 : 3}" fill="${colorFor(b.mean, l)}"/>`);
  });
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

export function buildDoctorReportHtml(input: DoctorReportInput): string {
  const { data, unit, limits: l } = input;
  const g = (v: number) => formatGlucose(v, unit);
  const uL = glucoseUnitLabel(unit);
  const stats = computeGlucoseStats(data.readings, l);
  const byCtx = averageByContext(data.readings);
  const ins = summarizeInsulin(data.doses);
  const carbs = summarizeCarbs(data.meals);
  const log = buildLogbook(data.readings, data.meals, data.doses);
  const gen = new Date(input.generatedAt);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const genLabel = `${p2(gen.getDate())}/${p2(gen.getMonth() + 1)}/${gen.getFullYear()} ${p2(gen.getHours())}:${p2(gen.getMinutes())}`;

  const statBox = (label: string, value: string, sub = '') =>
    `<div class="box"><div class="lbl">${label}</div><div class="val">${value}</div><div class="sub">${sub}</div></div>`;

  const a1cHtml = input.a1c.value !== null
    ? statBox('HbA1c estimada', `${formatNumber(input.a1c.value, 1)}%`, `ADAG, ${Math.min(input.a1c.spanDays, 90)} días, ${input.a1c.count} med.`)
    : statBox('HbA1c estimada', '—', escapeHtml(input.a1c.reason));

  const summary = stats
    ? `<div class="grid">
        ${statBox('Promedio', `${g(stats.mean)} <small>${uL}</small>`, `${stats.count} mediciones en ${stats.daysWithData} días`)}
        ${statBox('En rango', `${stats.pctInRange}%`, `${g(l.low)}–${g(l.high)} ${uL}`)}
        ${statBox('Desvío / CV', `${g(stats.sd)} · ${stats.cv}%`, `mín ${g(stats.min)} · máx ${g(stats.max)}`)}
        ${a1cHtml}
      </div>
      <div class="bar">
        ${stats.pctLow ? `<span style="flex:${stats.pctLow};background:${COLORS.low}"></span>` : ''}
        ${stats.pctInRange ? `<span style="flex:${stats.pctInRange};background:${COLORS.ok}"></span>` : ''}
        ${stats.pctHigh ? `<span style="flex:${stats.pctHigh};background:${COLORS.high}"></span>` : ''}
      </div>
      <p class="legend">
        <b style="color:${COLORS.low}">Debajo del rango ${stats.pctLow}%</b> ·
        <b style="color:${COLORS.ok}">En rango ${stats.pctInRange}%</b> ·
        <b style="color:${COLORS.high}">Arriba del rango ${stats.pctHigh}%</b><br/>
        Hipoglucemias (&lt; ${g(l.hypo)} ${uL}): <b>${stats.hypoCount}</b> · Hiperglucemias (&gt; ${g(l.hyper)} ${uL}): <b>${stats.hyperCount}</b>
      </p>`
    : '<p>No hay glucemias registradas en este período.</p>';

  const ctxTable = byCtx.length
    ? `<table class="small"><tr><th>Momento</th><th>Promedio (${uL})</th><th>Mediciones</th></tr>${byCtx
      .map((c) => `<tr><td>${CONTEXT_LABELS[c.context]}</td><td style="color:${colorFor(c.mean, l)}"><b>${g(c.mean)}</b></td><td>${c.count}</td></tr>`)
      .join('')}</table>`
    : '';

  const fc = (grams: number) => formatCarbs(grams, input.carbUnit, input.gramsPerPortion);
  const insulinHtml = `<table class="small">
    <tr><th></th><th>Total</th><th>Por día</th></tr>
    <tr><td>Insulina rápida</td><td>${formatNumber(ins.rapidTotalU)} U</td><td>${formatNumber(ins.rapidPerDayU)} U</td></tr>
    <tr><td>Insulina basal</td><td>${formatNumber(ins.basalTotalU)} U</td><td>${formatNumber(ins.basalPerDayU)} U</td></tr>
    <tr><td>Correcciones</td><td>${ins.correctionCount} (≈ ${formatNumber(ins.correctionU)} U)</td><td></td></tr>
    <tr><td>Carbohidratos</td><td>${fc(carbs.totalG)} en ${carbs.mealCount} comidas</td><td>${fc(carbs.perDayG)}</td></tr>
  </table>`;

  const prof = input.profile;
  const profileHtml = prof
    ? `<table class="small">
        <tr><th>Franja</th><th>Ratio (g/U)</th><th>Sensibilidad (FSI)</th></tr>
        ${prof.segments
          .map((s) => `<tr><td>${SEGMENT_LABELS[s.label]}${s.startMinute !== null ? ` (desde ${p2(Math.floor(s.startMinute / 60))}:${p2(s.startMinute % 60)})` : ''}</td><td>${formatNumber(s.icrGPerU)}</td><td>${formatIsf(s.isfMgdlPerU, unit)}</td></tr>`)
          .join('')}
      </table>
      <p class="legend">Objetivo ${g(prof.targetMgdl)} ${uL} · Rango ${g(prof.rangeLowMgdl)}–${g(prof.rangeHighMgdl)} ${uL} ·
      Rápida: ${escapeHtml(prof.rapidInsulinName || '—')} · Basal: ${escapeHtml(prof.basalInsulinName || '—')} ·
      Insulina activa ${formatNumber(prof.insulinDurationMin / 60)} h</p>`
    : '';

  const logRows = log
    .map((d) => `<tr>
      <td class="nowrap">${formatDayKey(d.key)}</td>
      <td>${d.readings
        .map((r) => `<span class="rd"><span class="t">${r.time}</span> <b style="color:${colorFor(r.valueMgdl, l)}">${g(r.valueMgdl)}</b>${r.context && r.context !== 'other' ? ` <span class="t">${CONTEXT_LABELS[r.context]}</span>` : ''}</span>`)
        .join(' ')}</td>
      <td class="num">${d.carbsG ? fc(d.carbsG) : ''}</td>
      <td class="num">${d.rapidU ? `${formatNumber(d.rapidU)} U` : ''}</td>
      <td class="num">${d.basalU ? `${formatNumber(d.basalU)} U` : ''}</td>
    </tr>`)
    .join('');

  const name = input.patientName?.trim();
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"/>
<style>
  @page { margin: 14mm 12mm; }
  body { font-family: -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #111418; font-size: 11px; }
  h1 { font-size: 20px; margin: 0 0 2px; color: #0B6E8A; }
  h2 { font-size: 14px; margin: 16px 0 6px; color: #0B6E8A; border-bottom: 2px solid #0B6E8A; padding-bottom: 3px; }
  .meta { color: ${COLORS.muted}; margin: 0 0 8px; }
  .grid { display: flex; gap: 8px; }
  .box { flex: 1; border: 1px solid #D5DAE0; border-radius: 8px; padding: 8px; }
  .lbl { color: ${COLORS.muted}; font-size: 10px; }
  .val { font-size: 20px; font-weight: 700; }
  .val small { font-size: 10px; font-weight: 400; color: ${COLORS.muted}; }
  .sub { color: ${COLORS.muted}; font-size: 9px; }
  .bar { display: flex; height: 12px; border-radius: 6px; overflow: hidden; margin: 10px 0 4px; background: #D5DAE0; }
  .legend { color: #333; margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 3px 5px; border-bottom: 1px solid #EEF1F4; vertical-align: top; }
  th { background: #E1F0F4; font-size: 10px; }
  table.small { width: auto; min-width: 60%; }
  .num { text-align: right; white-space: nowrap; }
  .nowrap { white-space: nowrap; }
  .rd { display: inline-block; margin-right: 8px; white-space: nowrap; }
  .t { color: ${COLORS.muted}; font-size: 9px; }
  .two { display: flex; gap: 16px; } .two > div { flex: 1; }
  tr { page-break-inside: avoid; }
  .foot { color: ${COLORS.muted}; font-size: 9px; margin-top: 14px; }
</style></head>
<body>
  <h1>Informe de diabetes${name ? ` — ${escapeHtml(name)}` : ''}</h1>
  <p class="meta">Período: <b>${escapeHtml(input.rangeLabel)}</b> · Generado el ${genLabel} con la app Mi Diabetes · Glucemia en ${uL}</p>

  <h2>Resumen de glucemia</h2>
  ${summary}

  <h2>Glucemia por día</h2>
  ${chartSvg(input)}
  <p class="legend">Punto: promedio del día (color según rango). Línea: mínimo a máximo. Franja verde: rango objetivo.</p>

  <div class="two">
    <div><h2>Promedio según el momento</h2>${ctxTable || '<p>Sin datos.</p>'}</div>
    <div><h2>Insulina y carbohidratos</h2>${insulinHtml}</div>
  </div>

  ${profileHtml ? `<h2>Tratamiento cargado en la app</h2>${profileHtml}` : ''}

  <h2>Registro diario</h2>
  ${log.length
    ? `<table><tr><th>Día</th><th>Glucemias (hora, valor, momento)</th><th class="num">Carbos</th><th class="num">Rápida</th><th class="num">Basal</th></tr>${logRows}</table>`
    : '<p>Sin registros en este período.</p>'}

  <p class="foot">
    "En rango" es el porcentaje de mediciones capilares dentro del rango, no el tiempo en rango de un sensor continuo.
    La HbA1c estimada usa la fórmula ADAG (promedio + 46,7) / 28,7 y no reemplaza el análisis de laboratorio.
    Los datos los cargó el paciente en la app.
  </p>
</body></html>`;
}
