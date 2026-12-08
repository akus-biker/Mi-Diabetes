import * as ImagePicker from 'expo-image-picker';
import { extractTextFromImage, isSupported } from 'expo-text-extractor';

export type PhotoSource = 'camera' | 'gallery';

export type OcrResult =
  | { kind: 'ok'; blocks: string[] }
  | { kind: 'canceled' }
  | { kind: 'no_permission' }
  | { kind: 'unsupported' }
  | { kind: 'error'; message: string };

/**
 * Saca (o elige) una foto de la tabla nutricional y lee el texto en el teléfono,
 * sin internet (Google ML Kit). La foto no se guarda en ningún lado.
 */
export async function photographLabel(source: PhotoSource): Promise<OcrResult> {
  if (!isSupported) return { kind: 'unsupported' };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { kind: 'no_permission' };
  }
  // La galería usa el selector de fotos de Android: no pide permiso.

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: 'images',
    allowsEditing: true, // para recortar solo la tabla: se lee mucho mejor
    quality: 1,
  };
  const res = source === 'camera'
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options);
  if (res.canceled || !res.assets?.[0]) return { kind: 'canceled' };

  try {
    const blocks = await extractTextFromImage(toNativePath(res.assets[0].uri));
    return { kind: 'ok', blocks };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** El módulo de Android espera una ruta de archivo, no "file://...". */
export function toNativePath(uri: string): string {
  if (uri.startsWith('file://')) return decodeURIComponent(uri.slice('file://'.length));
  return uri;
}
