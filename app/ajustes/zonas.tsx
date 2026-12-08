import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ZONE_AREAS, type InsulinKind, type ZoneArea } from '../../src/domain';
import { saveZoneAreas } from '../../src/data/repositories/settings';
import { useApp } from '../../src/features/app/AppContext';
import { AREA_LABELS, KIND_LABELS } from '../../src/i18n/es';
import { Button, Card, Chip, Row, Screen, T } from '../../src/ui/components';
import { showError } from '../../src/ui/confirm';

export default function Zonas() {
  const db = useSQLiteContext();
  const { settings, reload } = useApp();
  const [areas, setAreas] = useState<Record<InsulinKind, ZoneArea[]>>(settings.zoneAreas);

  const toggle = (k: InsulinKind, a: ZoneArea) =>
    setAreas((s) => ({ ...s, [k]: s[k].includes(a) ? s[k].filter((x) => x !== a) : [...s[k], a] }));

  async function save() {
    try {
      await saveZoneAreas(db, areas);
      await reload();
      router.back();
    } catch (e) {
      showError(e);
    }
  }

  return (
    <Screen>
      <T>Elegí en qué zonas del cuerpo te aplicás cada insulina. La app va a sugerir y mostrar solo esas, rotando para que no repitas el mismo lugar.</T>
      <T muted size={14}>Si tu médico te indicó zonas específicas (por ejemplo, basal en muslos o glúteos), marcá esas.</T>
      {(['rapid', 'basal'] as const).map((k) => (
        <Card key={k}>
          <T bold size={18}>Insulina {KIND_LABELS[k].toLowerCase()}</T>
          <Row wrap>
            {ZONE_AREAS.map((a) => (
              <Chip key={a} label={AREA_LABELS[a]} selected={areas[k].includes(a)} onPress={() => toggle(k, a)} />
            ))}
          </Row>
        </Card>
      ))}
      <Button big title="Guardar" onPress={save} />
    </Screen>
  );
}
