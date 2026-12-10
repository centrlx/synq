import crypto from 'node:crypto';
import { env } from '../config/env.js';

/**
 * JWT (RFC 7519) на встроенном модуле node:crypto, без сторонних библиотек.
 * Токен: base64url(header).base64url(payload).base64url(HMAC-SHA256(header.payload, secret)).
 */
const ALGORITHM = 'HS256';
const ISSUER = 'synq-api';

/** Ошибка проверки токена; name = 'TokenExpiredError' для истёкшего срока. */
export class JwtError extends Error {
  constructor(message, name = 'JsonWebTokenError') {
    super(message);
    this.name = name;
  }
}

const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const hmac = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

/** Срок жизни: число секунд или строка '30s', '15m', '12h', '7d'. */
export function parseDuration(value) {
  if (typeof value === 'number') return value;
  const match = /^(\d+)\s*([smhd]?)$/.exec(String(value).trim());
  if (!match) throw new Error(`Некорректный срок действия токена: ${value}`);
  const units = { '': 1, s: 1, m: 60, h: 3600, d: 86400 };
  return Number(match[1]) * units[match[2]];
}

export function sign(payload, secret, { subject, issuer, expiresIn }) {
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: ALGORITHM, typ: 'JWT' });
  const body = encode({ ...payload, sub: subject, iss: issuer, iat: now, exp: now + parseDuration(expiresIn) });
  return `${header}.${body}.${hmac(`${header}.${body}`, secret)}`;
}

export function verify(token, secret, { issuer }) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new JwtError('Некорректный формат токена');
  const [header, body, signature] = parts;

  let head;
  let payload;
  try {
    head = JSON.parse(Buffer.from(header, 'base64url').toString());
    payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  } catch {
    throw new JwtError('Токен повреждён');
  }

  // Алгоритм фиксирован: токен с "alg": "none" или другим алгоритмом отклоняется.
  if (head.alg !== ALGORITHM) throw new JwtError('Недопустимый алгоритм подписи');

  // Сравнение подписей за постоянное время — защита от timing-атаки.
  const expected = Buffer.from(hmac(`${header}.${body}`, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new JwtError('Неверная подпись токена');
  }

  if (payload.iss !== issuer) throw new JwtError('Неверный издатель токена');
  if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw new JwtError('Срок действия токена истёк', 'TokenExpiredError');
  }
  return payload;
}

export function signAccessToken(user) {
  return sign({ role: user.role }, env.JWT_SECRET, { subject: user.id, issuer: ISSUER, expiresIn: env.JWT_EXPIRES_IN });
}

export function verifyAccessToken(token) {
  return verify(token, env.JWT_SECRET, { issuer: ISSUER });
}
