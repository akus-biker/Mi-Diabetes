import { File, Paths } from 'expo-file-system';
import { printToFileAsync } from 'expo-print';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

/**
 * Guarda un archivo temporal y abre el menú "Compartir" de Android,
 * para mandarlo por WhatsApp o mail, o guardarlo en Drive o en Descargas.
 */
async function share(file: File, mimeType: string, dialogTitle: string) {
  if (!(await isAvailableAsync())) throw new Error('Este celular no permite compartir archivos.');
  await shareAsync(file.uri, { mimeType, dialogTitle });
}

function freshFile(name: string): File {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  return f;
}

/** HTML → PDF (tamaño A4) → menú compartir. */
export async function sharePdfFromHtml(html: string, fileName: string, dialogTitle: string) {
  const { uri } = await printToFileAsync({ html, width: 595, height: 842 });
  const tmp = new File(uri);
  const dest = freshFile(fileName);
  await tmp.move(dest);
  await share(dest, 'application/pdf', dialogTitle);
}

export async function shareTextFile(text: string, fileName: string, mimeType: string, dialogTitle: string) {
  const f = freshFile(fileName);
  f.create();
  await f.write(text);
  await share(f, mimeType, dialogTitle);
}

/** Lee un archivo elegido por el usuario (uri de expo-document-picker). */
export async function readPickedFile(uri: string): Promise<string> {
  return new File(uri).text();
}
