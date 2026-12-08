import { FlexWidget, TextWidget, type ColorProp } from 'react-native-android-widget';
import type { WidgetModel } from './widgetModel';

export const WIDGET_NAME = 'Glucemia';
/** Abre directo la pantalla "Nueva glucemia" (scheme de app.json). */
export const NEW_GLUCOSE_URI = 'midiabetes://glucemia/nueva';

interface Colors {
  bg: ColorProp; text: ColorProp; muted: ColorProp; primary: ColorProp; primaryText: ColorProp;
  danger: ColorProp; warning: ColorProp; ok: ColorProp;
}
// Mismos colores que la app (src/ui/theme.ts).
const LIGHT: Colors = {
  bg: '#FFFFFF', text: '#111418', muted: '#5B6470', primary: '#1565C0', primaryText: '#FFFFFF',
  danger: '#C62828', warning: '#B26A00', ok: '#2E7D32',
};
const DARK: Colors = {
  bg: '#1A1F25', text: '#EEF1F4', muted: '#9AA4AF', primary: '#64A8F0', primaryText: '#0E1114',
  danger: '#EF6F6C', warning: '#F2B04C', ok: '#6CC070',
};

function valueColor(c: Colors, m: WidgetModel): ColorProp {
  if (m.stale) return c.muted;
  if (m.status === 'hypo') return c.danger;
  if (m.status === 'high') return c.warning;
  if (m.status === 'ok') return c.ok;
  return c.text;
}

function View({ m, c }: { m: WidgetModel; c: Colors }) {
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      accessibilityLabel="Abrir Mi Diabetes"
      style={{
        height: 'match_parent', width: 'match_parent', backgroundColor: c.bg, borderRadius: 20,
        padding: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      }}
    >
      <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'center', height: 'match_parent' }}>
        <TextWidget text="Última glucemia" style={{ fontSize: 13, color: c.muted }} />
        {m.kind === 'reading' ? (
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <TextWidget text={m.value} style={{ fontSize: 36, fontWeight: 'bold', color: valueColor(c, m) }} />
            <TextWidget text={` ${m.unit}`} style={{ fontSize: 13, color: c.muted, marginBottom: 6 }} />
          </FlexWidget>
        ) : (
          <TextWidget text="—" style={{ fontSize: 36, fontWeight: 'bold', color: c.muted }} />
        )}
        <TextWidget text={m.when} maxLines={1} truncate="END" style={{ fontSize: 13, color: c.muted }} />
      </FlexWidget>
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: NEW_GLUCOSE_URI }}
        accessibilityLabel="Cargar una glucemia"
        style={{
          backgroundColor: c.primary, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12,
          flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <TextWidget text="+" style={{ fontSize: 26, fontWeight: 'bold', color: c.primaryText }} />
        <TextWidget text="Cargar" style={{ fontSize: 14, fontWeight: 'bold', color: c.primaryText }} />
      </FlexWidget>
    </FlexWidget>
  );
}

/** Versión clara y oscura: Android elige según el tema del teléfono. */
export function GlucoseWidget(m: WidgetModel) {
  return { light: <View m={m} c={LIGHT} />, dark: <View m={m} c={DARK} /> };
}
