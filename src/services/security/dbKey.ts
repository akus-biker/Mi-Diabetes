import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const KEY_NAME = 'mi_diabetes_db_key_v1';

/**
 * Clave aleatoria de 256 bits para cifrar la base (SQLCipher).
 * Se genera una sola vez y queda guardada en el Keystore de Android vía SecureStore.
 */
export async function getOrCreateDbKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing && isHexKey(existing)) return existing;
  const bytes = Crypto.getRandomBytes(32);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, hex, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return hex;
}

export function isHexKey(k: string): boolean {
  return /^[0-9a-f]{64}$/.test(k);
}
