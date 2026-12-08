import * as Crypto from 'expo-crypto';

export const newId = () => Crypto.randomUUID();

/** Huso horario del momento (minutos al este de UTC; Argentina = −180). */
export const tzOffsetMin = (ts: number) => -new Date(ts).getTimezoneOffset();

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
