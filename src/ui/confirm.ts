import { Alert } from 'react-native';

/** Diálogo de confirmación nativo, como promesa. */
export function confirmAsync(title: string, message: string, okText = 'Sí, es correcto'): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Corregir', style: 'cancel', onPress: () => resolve(false) },
      { text: okText, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export function showError(e: unknown) {
  Alert.alert('No se pudo guardar', e instanceof Error ? e.message : String(e));
}
