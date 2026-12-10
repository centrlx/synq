import { env } from '../config/env.js';

/**
 * CORS (Cross-Origin Resource Sharing) без сторонних библиотек.
 * Браузер разрешает странице с другого источника читать ответ API, только если
 * сервер вернул заголовок Access-Control-Allow-Origin с её источником.
 */
const METHODS = 'GET,POST,PATCH,DELETE';
const HEADERS = 'Content-Type,Authorization';

export function cors(req, res, next) {
  const origin = req.headers.origin;
  // Запросы без Origin (curl, Postman, тот же сайт) CORS не касаются.
  // Чужой источник получает заголовки, только если он есть в списке CORS_ORIGIN.
  if (origin && env.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  res.setHeader('Vary', 'Origin'); // ответ зависит от Origin — важно для кэшей

  // Предварительный (preflight) запрос OPTIONS: браузер спрашивает, какие методы и заголовки можно
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', METHODS);
    res.setHeader('Access-Control-Allow-Headers', HEADERS);
    res.setHeader('Access-Control-Max-Age', '600'); // браузер запомнит ответ на 10 минут
    return res.status(204).end();
  }
  next();
}
