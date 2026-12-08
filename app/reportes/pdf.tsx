import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { A1C_WINDOW_DAYS, estimateA1c, lastDays } from '../../src/domain';
import { loadReportData } from '../../src/data/repositories/reports';
import { useApp } from '../../src/features/app/AppContext';
import { buildDoctorReportHtml } from '../../src/features/export/doctorReport';
import { sharePdfFromHtml } from '../../src/services/share/shareFile';
import { Button, Card, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';

const DAY = 24 * 3600_000;
const OPTIONS = [14, 30, 90];

export default function PdfMedico() {
  const db = useSQLiteContext();
  const { settings, profile } = useApp();
  const [days, setDays] = useState(30);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    try {
      const now = Date.now();
      const range = lastDays(days, now);
      const [data, last90] = await Promise.all([
        loadReportData(db, range.from, range.to),
        loadReportData(db, now - A1C_WINDOW_DAYS * DAY, now + 1),
      ]);
      const dayKeys: string[] = [];
      const start = new Date(range.from);
      for (let i = 0; i < days; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        dayKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
      }
      const html = buildDoctorReportHtml({
        data, rangeLabel: range.label, dayKeys, generatedAt: now, patientName: name,
        unit: settings.glucoseUnit, carbUnit: settings.carbUnit, gramsPerPortion: settings.gramsPerPortion,
        limits: {
          hypo: settings.hypoThreshold, hyper: settings.hyperThreshold,
          low: profile?.rangeLowMgdl ?? 70, high: profile?.rangeHighMgdl ?? 180,
        },
        profile, a1c: estimateA1c(last90.readings),
      });
      const d = new Date(now);
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      await sharePdfFromHtml(html, `informe-diabetes-${stamp}.pdf`, 'Compartir informe');
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card>
        <T bold size={18}>¿Qué período querés mostrar?</T>
        <Row gap={8}>
          {OPTIONS.map((o) => (
            <Chip key={o} label={`Últimos ${o} días`} selected={days === o} onPress={() => setDays(o)} />
          ))}
        </Row>
        <Field label="Tu nombre (opcional, sale en el título)" value={name} onChangeText={setName} autoCapitalize="words" />
      </Card>
      <Card>
        <T bold>El PDF incluye</T>
        <T>• Promedio, % en rango, hipos e hipers y variabilidad</T>
        <T>• HbA1c estimada (si hay 30 días o más de datos)</T>
        <T>• Gráfico de cada día y promedio según el momento</T>
        <T>• Insulina rápida, basal, correcciones y carbohidratos</T>
        <T>• Tu tratamiento (ratios y sensibilidad por franja)</T>
        <T>• Registro día por día</T>
      </Card>
      {busy ? <ActivityIndicator size="large" /> : null}
      <Button big icon="file-pdf-box" title="Crear y compartir PDF" onPress={generate} disabled={busy} />
      <T muted size={13}>
        Se abre el menú para compartir: podés mandarlo por WhatsApp o mail, o guardarlo en Drive o en el celular.
      </T>
    </Screen>
  );
}
