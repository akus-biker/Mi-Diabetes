import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { checkManualDose, formatNumber, parseDecimal, validateDoseUnits, type InsulinKind } from '../../src/domain';
import { addInsulinDose, listDosesSince, type DosePurpose } from '../../src/data/repositories/insulin';
import { useApp } from '../../src/features/app/AppContext';
import { SitePicker } from '../../src/features/insulin/SitePicker';
import { useSites } from '../../src/features/insulin/useSites';
import { KIND_LABELS, formatTime, siteLabel } from '../../src/i18n/es';
import { afterDoseSaved } from '../../src/services/notifications/notifications';
import { Button, Chip, Field, Row, Screen, T } from '../../src/ui/components';
import { confirmAsync, showError } from '../../src/ui/confirm';

const WHEN = [
  { label: 'Ahora', min: 0 },
  { label: 'Hace 15 min', min: 15 },
  { label: 'Hace 30 min', min: 30 },
  { label: 'Hace 1 h', min: 60 },
  { label: 'Hace 2 h', min: 120 },
];

const PURPOSES: { value: Exclude<DosePurpose, 'basal'>; label: string }[] = [
  { value: 'correction', label: 'Corrección' },
  { value: 'meal', label: 'Comida' },
  { value: 'meal_and_correction', label: 'Comida + corrección' },
];

export default function NuevaInsulina() {
  const db = useSQLiteContext();
  const { profile, bumpData } = useApp();
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<InsulinKind>(params.kind === 'basal' ? 'basal' : 'rapid');
  const [text, setText] = useState('');
  const [agoMin, setAgoMin] = useState(0);
  const [purpose, setPurpose] = useState<Exclude<DosePurpose, 'basal'>>('correction');
  const [site, setSite] = useState<string | null>(null);
  const [sitePicked, setSitePicked] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const sites = useSites(kind);

  // La zona sugerida viene marcada; si la cambiás a mano, se respeta.
  useEffect(() => {
    if (!sitePicked) setSite(sites.suggested);
  }, [sites.suggested, sitePicked]);

  const insulinName = kind === 'basal' ? profile?.basalInsulinName : profile?.rapidInsulinName;

  async function save() {
    const units = parseDecimal(text);
    if (units === null) {
      Alert.alert('Dosis', 'Escribí cuántas unidades te pusiste.');
      return;
    }
    const v = validateDoseUnits(units);
    if (v.level === 'reject') {
      Alert.alert('Dosis', v.message!);
      return;
    }
    const ts = Date.now() - agoMin * 60_000;
    const previous = await listDosesSince(db, ts - 24 * 3600_000);
    const check = checkManualDose({ kind, units, ts }, previous, profile?.maxBolusU ?? null);
    if (check.level === 'confirm' && !(await confirmAsync('Revisá', check.message!, 'Sí, registrar'))) return;

    const ok = await confirmAsync(
      'Confirmar',
      `¿Registrar ${formatNumber(units, 2)} U de ${KIND_LABELS[kind].toLowerCase()}${insulinName ? ` (${insulinName})` : ''} a las ${formatTime(ts)}${site ? ` en ${siteLabel(site).toLowerCase()}` : ''}?`,
      'Sí, registrar',
    );
    if (!ok) return;

    setSaving(true);
    try {
      const id = await addInsulinDose(db, {
        ts, kind, units, purpose: kind === 'rapid' ? purpose : undefined,
        insulinName: insulinName ?? null, siteZone: site, note: note.trim() || null,
      });
      await afterDoseSaved(db, { id, ts, kind });
      bumpData();
      router.dismissTo('/');
    } catch (e) {
      showError(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <Row>
        {(['rapid', 'basal'] as const).map((k) => (
          <Chip
            key={k}
            label={`${KIND_LABELS[k]}${(k === 'basal' ? profile?.basalInsulinName : profile?.rapidInsulinName) ? ` · ${k === 'basal' ? profile?.basalInsulinName : profile?.rapidInsulinName}` : ''}`}
            selected={kind === k}
            onPress={() => {
              setKind(k);
              setSitePicked(false);
            }}
          />
        ))}
      </Row>
      {kind === 'rapid' ? (
        <T muted size={14}>Para un bolo de comida conviene usar "Voy a comer": calcula la dosis y descuenta la insulina activa. Acá registrás lo que ya te pusiste.</T>
      ) : null}

      <Field
        big
        autoFocus
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder="0"
        accessibilityLabel="Unidades de insulina"
      />
      <T muted center>unidades</T>

      <T muted size={14}>¿Cuándo?</T>
      <Row wrap>
        {WHEN.map((w) => <Chip key={w.min} label={w.label} selected={agoMin === w.min} onPress={() => setAgoMin(w.min)} />)}
      </Row>

      {kind === 'rapid' ? (
        <>
          <T muted size={14}>¿Para qué?</T>
          <Row wrap>
            {PURPOSES.map((x) => <Chip key={x.value} label={x.label} selected={purpose === x.value} onPress={() => setPurpose(x.value)} />)}
          </Row>
        </>
      ) : null}

      <Button big title="Guardar" onPress={save} disabled={saving} />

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

      <Field label="Nota (opcional)" value={note} onChangeText={setNote} placeholder="Ej.: me olvidé y me la puse tarde" />
      <Button big title="Guardar" onPress={save} disabled={saving} />
    </Screen>
  );
}
