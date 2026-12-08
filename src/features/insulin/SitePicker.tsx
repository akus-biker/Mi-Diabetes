import { Pressable, Text, View } from 'react-native';
import { INJECTION_SITES, lastUseBySite, recentlyUsed, type SiteUse, type ZoneArea } from '../../domain';
import { AREA_LABELS, PART_LABELS, SIDE_LABELS, siteLabel, timeAgo } from '../../i18n/es';
import { Banner, Card, Icon, Row, T } from '../../ui/components';
import { FONT, usePalette } from '../../ui/theme';

/**
 * Mapa de zonas: cada zona del cuerpo con sus 4 subzonas (izquierda/derecha × arriba/abajo).
 * Muestra cuándo usaste cada una y marca la sugerida (la que usaste hace más tiempo).
 */
export function SitePicker({
  areas, history, value, suggested, onChange,
}: {
  areas: ZoneArea[];
  history: SiteUse[];
  value: string | null;
  suggested: string | null;
  onChange: (code: string | null) => void;
}) {
  const p = usePalette();
  const last = lastUseBySite(history);
  const now = Date.now();
  const recent = value ? recentlyUsed(history, value, now) : null;

  return (
    <View style={{ gap: 10 }}>
      <T bold size={18}>¿Dónde te la aplicás?</T>
      {suggested ? (
        <Row gap={6}>
          <Icon name="star" size={18} color={p.ok} />
          <View style={{ flex: 1 }}><T muted size={14}>Sugerida: {siteLabel(suggested)} (la que usaste hace más tiempo)</T></View>
        </Row>
      ) : null}
      {areas.map((area) => (
        <Card key={area} style={{ paddingVertical: 10 }}>
          <T bold>{AREA_LABELS[area]}</T>
          {(['sup', 'inf'] as const).map((part) => (
            <View key={part} style={{ flexDirection: 'row', gap: 8 }}>
              {(['izq', 'der'] as const).map((side) => {
                const site = INJECTION_SITES.find((s) => s.area === area && s.side === side && s.part === part)!;
                const selected = value === site.code;
                const isSuggested = suggested === site.code;
                const ts = last.get(site.code);
                return (
                  <Pressable
                    key={site.code}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${siteLabel(site.code)}. ${ts ? `Última vez ${timeAgo(ts, now)}` : 'Nunca usada'}${isSuggested ? '. Sugerida' : ''}`}
                    onPress={() => onChange(selected ? null : site.code)}
                    style={{
                      flex: 1, minHeight: 60, borderRadius: 12, borderWidth: isSuggested && !selected ? 2 : 1,
                      borderColor: selected ? p.primary : isSuggested ? p.ok : p.border,
                      backgroundColor: selected ? p.primary : p.card,
                      padding: 8, justifyContent: 'center',
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      {isSuggested ? <Icon name="star" size={16} color={selected ? p.primaryText : p.ok} /> : null}
                      <Text style={{ color: selected ? p.primaryText : p.text, fontSize: 16, fontWeight: '700', fontFamily: FONT }}>
                        {SIDE_LABELS[side]} {PART_LABELS[part]}
                      </Text>
                    </View>
                    <Text style={{ color: selected ? p.primaryText : p.muted, fontSize: 13, fontFamily: FONT }}>
                      {ts ? timeAgo(ts, now) : 'nunca'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </Card>
      ))}
      <T muted size={12}>Izquierda y derecha son las tuyas (no las del dibujo). Tocá de nuevo para no indicar zona.</T>
      {recent ? (
        <Banner kind="warning">{`Usaste esta zona ${timeAgo(recent, now)}. Si podés, elegí otra para cuidar la piel.`}</Banner>
      ) : null}
    </View>
  );
}
