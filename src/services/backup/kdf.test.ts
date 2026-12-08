import * as nodeCrypto from 'crypto';
import { fromBase64, hmacSha256, pbkdf2Sha256, sha256, toBase64, utf8Decode, utf8Encode } from './kdf';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

describe('utilidades del backup cifrado', () => {
  it('UTF-8 ida y vuelta, con tildes, ñ y emojis', () => {
    const s = 'Glucemia 120 · ñandú — 🍽💉 «año»';
    expect(Buffer.from(utf8Encode(s)).toString('utf8')).toBe(s);
    expect(utf8Decode(Buffer.from(s, 'utf8'))).toBe(s);
  });

  it('base64 igual que Node, para todos los largos', () => {
    for (let n = 0; n < 70; n++) {
      const b = nodeCrypto.randomBytes(n);
      expect(toBase64(b)).toBe(b.toString('base64'));
      expect(hex(fromBase64(b.toString('base64')))).toBe(b.toString('hex'));
    }
  });

  it('SHA-256 y HMAC iguales que Node', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 200]) {
      const b = nodeCrypto.randomBytes(n);
      expect(hex(sha256(b))).toBe(nodeCrypto.createHash('sha256').update(b).digest('hex'));
      const key = nodeCrypto.randomBytes(n % 3 === 0 ? 100 : 20);
      expect(hex(hmacSha256(key, b))).toBe(nodeCrypto.createHmac('sha256', key).update(b).digest('hex'));
    }
  });

  it('PBKDF2 igual que Node', () => {
    const pw = utf8Encode('mi contraseña');
    const salt = nodeCrypto.randomBytes(16);
    expect(hex(pbkdf2Sha256(pw, salt, 1000))).toBe(nodeCrypto.pbkdf2Sync(Buffer.from(pw), salt, 1000, 32, 'sha256').toString('hex'));
    expect(hex(pbkdf2Sha256(pw, salt, 3, 48))).toBe(nodeCrypto.pbkdf2Sync(Buffer.from(pw), salt, 3, 48, 'sha256').toString('hex'));
  });
});
