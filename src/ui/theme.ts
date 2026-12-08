import { useColorScheme } from 'react-native';
import { useApp } from '../features/app/AppContext';

export interface Palette {
  bg: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  primaryText: string;
  danger: string;
  warning: string;
  ok: string;
  hypoBg: string;
  hyperBg: string;
}

const light: Palette = {
  bg: '#F4F6F8', card: '#FFFFFF', text: '#111418', muted: '#5B6470', border: '#D5DAE0',
  primary: '#1565C0', primaryText: '#FFFFFF', danger: '#C62828', warning: '#B26A00', ok: '#2E7D32',
  hypoBg: '#FDECEA', hyperBg: '#FFF4E5',
};
const dark: Palette = {
  bg: '#0E1114', card: '#1A1F25', text: '#EEF1F4', muted: '#9AA4AF', border: '#2C333B',
  primary: '#64A8F0', primaryText: '#0E1114', danger: '#EF6F6C', warning: '#F2B04C', ok: '#6CC070',
  hypoBg: '#3A1716', hyperBg: '#3A2A10',
};

export function useIsDark(): boolean {
  const scheme = useColorScheme();
  const { settings } = useApp();
  if (settings.theme === 'dark') return true;
  if (settings.theme === 'light') return false;
  return scheme === 'dark';
}

export function usePalette(): Palette {
  return useIsDark() ? dark : light;
}

/** Color según la glucemia: rojo hipo, naranja hiper, verde en rango. */
export function glucoseColor(p: Palette, mgdl: number, hypo: number, hyper: number, low: number, high: number) {
  if (mgdl < hypo) return p.danger;
  if (mgdl > hyper) return p.warning;
  if (mgdl < low || mgdl > high) return p.warning;
  return p.ok;
}
