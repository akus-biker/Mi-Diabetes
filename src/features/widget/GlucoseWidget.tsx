import { FlexWidget, TextWidget, type ColorProp } from 'react-native-android-widget';
import type { WidgetModel } from './widgetModel';

export const WIDGET_NAME = 'Glucemia';
/** Abre directo la pantalla "Nueva glucemia" (scheme de app.json). */
export const NEW_GLUCOSE_URI = 'midiabetes://glucemia/nueva';

interface Colors {
  bg: ColorProp; text: ColorProp; muted: ColorProp; primary: ColorProp; primaryText: ColorProp;
  danger: ColorProp; warning: ColorProp; ok: ColorProp;
}
// Mismos colores que la app (src/ui/theme.ts, estética "Fresca").
const LIGHT: Colors = {
  bg: '#FFFFFF', text: '#0F1E25', muted: '#4F6A73', primary: '#0B6E8A', primaryText: '#FFFFFF',
  danger: '#C62828', warning: '#B45309', ok: '#2E7D32',
};
const DARK: Colors = {
  bg: '#142228', text: '#E8F1F4', muted: '#93AEB7', primary: '#5CC3DE', primaryText: '#0B1418',
  danger: '#FF7B78', warning: '#F5B451', ok: '#6FCF73',
};
// Letra Inter, copiada al APK por el plugin del widget (app.json → fonts).
const REGULAR = 'Inter_400Regular';
const BOLD = 'Inter_800ExtraBold';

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
        height: 'match_parent', width: 'match_parent', backgroundColor: c.bg, borderRadius: 24,
        padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      }}
    >
      <FlexWidget style={{ flex: 1, flexDirection: 'column', justifyContent: 'center', height: 'match_parent' }}>
        <TextWidget text="Última glucemia" style={{ fontSize: 13, color: c.muted, fontFamily: REGULAR }} />
        {m.kind === 'reading' ? (
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <TextWidget text={m.value} style={{ fontSize: 38, fontFamily: BOLD, color: valueColor(c, m) }} />
            <TextWidget text={` ${m.unit}`} style={{ fontSize: 13, color: c.muted, marginBottom: 6, fontFamily: REGULAR }} />
          </FlexWidget>
        ) : (
          <TextWidget text="—" style={{ fontSize: 38, fontFamily: BOLD, color: c.muted }} />
        )}
        <TextWidget text={m.when} maxLines={1} truncate="END" style={{ fontSize: 13, color: c.muted, fontFamily: REGULAR }} />
      </FlexWidget>
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: NEW_GLUCOSE_URI }}
        accessibilityLabel="Cargar una glucemia"
        style={{
          backgroundColor: c.primary, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12,
          flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        }}
      >
        <TextWidget text="+" style={{ fontSize: 26, fontFamily: BOLD, color: c.primaryText }} />
        <TextWidget text="Cargar" style={{ fontSize: 14, fontFamily: BOLD, color: c.primaryText }} />
      </FlexWidget>
    </FlexWidget>
  );
}

/** Versión clara y oscura: Android elige según el tema del teléfono. */
export function GlucoseWidget(m: WidgetModel) {
  return { light: <View m={m} c={LIGHT} />, dark: <View m={m} c={DARK} /> };
}
