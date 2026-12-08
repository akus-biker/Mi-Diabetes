import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync, getRandomBytes } from 'expo-crypto';
import { validateBackup, type BackupPayload } from '../../data/backup/backupData';
import { fromBase64, pbkdf2Sha256, toBase64, utf8Decode, utf8Encode } from './kdf';

/**
 * Formato del archivo de backup (.json):
 * - Sin contraseña: { format, version, encrypted: false, payload }
 * - Con contraseña: { format, version, encrypted: true, kdf, cipher, data }
 *   La contraseña se convierte en clave con PBKDF2-SHA256 y los datos se cifran con AES-256-GCM.
 *   Sin la contraseña no se puede leer (ni recuperar).
 */

export const FILE_FORMAT = 'mi-diabetes-backup-file';
export const KDF_ITERATIONS = 30_000;
export const MIN_PASSWORD_LENGTH = 6;

interface PlainFile {
  format: typeof FILE_FORMAT;
  version: 1;
  encrypted: false;
  payload: BackupPayload;
}
interface EncryptedFile {
  format: typeof FILE_FORMAT;
  version: 1;
  encrypted: true;
  createdAt: number;
  kdf: { name: 'PBKDF2-SHA256'; iterations: number; salt: string };
  cipher: 'AES-256-GCM';
  data: string;
}
type BackupFile = PlainFile | EncryptedFile;

export class WrongPasswordError extends Error {
  constructor() {
    super('La contraseña no es correcta.');
    this.name = 'WrongPasswordError';
  }
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number) {
  return AESEncryptionKey.import(pbkdf2Sha256(utf8Encode(password), salt, iterations, 32));
}

/** Arma el texto del archivo. Con `password` vacío o null, queda sin cifrar. */
export async function serializeBackup(payload: BackupPayload, password?: string | null): Promise<string> {
  if (!password) {
    const f: PlainFile = { format: FILE_FORMAT, version: 1, encrypted: false, payload };
    return JSON.stringify(f);
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`La contraseña tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  }
  const salt = getRandomBytes(16);
  const key = await deriveKey(password, salt, KDF_ITERATIONS);
  const sealed = await aesEncryptAsync(utf8Encode(JSON.stringify(payload)), key);
  const f: EncryptedFile = {
    format: FILE_FORMAT,
    version: 1,
    encrypted: true,
    createdAt: payload.createdAt,
    kdf: { name: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS, salt: toBase64(salt) },
    cipher: 'AES-256-GCM',
    data: toBase64(await sealed.combined('bytes')),
  };
  return JSON.stringify(f);
}

function parseFile(text: string): BackupFile {
  let f: Partial<BackupFile>;
  try {
    f = JSON.parse(text);
  } catch {
    throw new Error('Este archivo no es un backup de Mi Diabetes.');
  }
  if (!f || f.format !== FILE_FORMAT) throw new Error('Este archivo no es un backup de Mi Diabetes.');
  if (f.version !== 1) throw new Error('El backup es de una versión más nueva de la app. Actualizá la app y probá de nuevo.');
  return f as BackupFile;
}

/** true si el archivo pide contraseña. */
export function needsPassword(text: string): boolean {
  return parseFile(text).encrypted;
}

/** Lee el archivo (descifrándolo si hace falta) y valida su contenido. */
export async function parseBackup(text: string, password?: string | null): Promise<BackupPayload> {
  const f = parseFile(text);
  if (!f.encrypted) return validateBackup(f.payload);
  if (!password) throw new WrongPasswordError();
  if (f.kdf?.name !== 'PBKDF2-SHA256' || f.cipher !== 'AES-256-GCM' || !(f.kdf.iterations > 0)) {
    throw new Error('El backup está dañado.');
  }
  const key = await deriveKey(password, fromBase64(f.kdf.salt), f.kdf.iterations);
  let plain: Uint8Array;
  try {
    plain = (await aesDecryptAsync(AESSealedData.fromCombined(fromBase64(f.data)), key)) as Uint8Array;
  } catch {
    // AES-GCM detecta tanto una contraseña equivocada como un archivo modificado.
    throw new WrongPasswordError();
  }
  let data: unknown;
  try {
    data = JSON.parse(utf8Decode(plain));
  } catch {
    throw new Error('El backup está dañado.');
  }
  return validateBackup(data);
}

/** Nombre sugerido: mi-diabetes-backup-2026-12-08.json */
export function backupFileName(now = Date.now()): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `mi-diabetes-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}
