import crypto from 'node:crypto';
import { promisify } from 'node:util';

/**
 * Хеширование паролей алгоритмом Argon2id — встроенный crypto.argon2 (Node.js ≥ 24.7).
 * Параметры — минимальная рекомендация OWASP: 19 МиБ памяти, 2 прохода, 1 поток.
 * Хеш хранится в стандартном PHC-формате вместе с параметрами и солью:
 *   $argon2id$v=19$m=19456,t=2,p=1$<соль base64>$<хеш base64>
 */
const argon2 = promisify(crypto.argon2);
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const b64 = (buf) => buf.toString('base64').replace(/=+$/, '');

async function derive(password, nonce, { memory, passes, parallelism, tagLength }) {
  return argon2('argon2id', { message: Buffer.from(password, 'utf8'), nonce, memory, passes, parallelism, tagLength });
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16); // уникальная соль для каждого пароля
  const hash = await derive(password, salt, PARAMS);
  const { memory, passes, parallelism } = PARAMS;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password, stored) {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(stored ?? '');
  if (!match) return false;
  const [, memory, passes, parallelism, salt, hash] = match;
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), {
    memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism), tagLength: expected.length,
  });
  // Сравнение за постоянное время: по задержке нельзя угадать совпавшие байты.
  return crypto.timingSafeEqual(actual, expected);
}
