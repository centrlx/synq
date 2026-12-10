/**
 * Конфигурация из переменных окружения.
 * .env загружается встроенной функцией Node.js process.loadEnvFile() (Node ≥ 20.12):
 * переменные, уже заданные в окружении, она не перезаписывает.
 */
try {
  process.loadEnvFile();
} catch (err) {
  // .env может не быть, если переменные заданы в окружении (например, на сервере)
  if (err.code !== 'ENOENT') throw err;
}

const errors = [];
const e = process.env;

function text(name, { fallback, required = false, min } = {}) {
  const value = e[name]?.trim() || fallback || '';
  if (required && !value) errors.push(`${name}: обязательная переменная`);
  else if (min && value && value.length < min) errors.push(`${name}: должна содержать не менее ${min} символов`);
  return value;
}

function integer(name, { fallback, min = 1, max = Number.MAX_SAFE_INTEGER }) {
  const raw = e[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    errors.push(`${name}: ожидается целое число от ${min} до ${max}`);
  }
  return value;
}

const NODE_ENV = text('NODE_ENV', { fallback: 'development' });
if (!['development', 'production'].includes(NODE_ENV)) {
  errors.push('NODE_ENV: допустимо development или production');
}

const raw = {
  NODE_ENV,
  PORT: integer('PORT', { fallback: 4000, max: 65535 }),
  DATABASE_URL: text('DATABASE_URL', { required: true }),
  // Короткий секрет можно подобрать перебором, поэтому не менее 32 символов
  JWT_SECRET: text('JWT_SECRET', { required: true, min: 32 }),
  JWT_EXPIRES_IN: text('JWT_EXPIRES_IN', { fallback: '12h' }),
  CORS_ORIGIN: text('CORS_ORIGIN', { fallback: 'http://localhost:4000' }),
  SUPABASE_URL: text('SUPABASE_URL'),
  SUPABASE_SERVICE_ROLE_KEY: text('SUPABASE_SERVICE_ROLE_KEY'),
  SUPABASE_IMAGES_BUCKET: text('SUPABASE_IMAGES_BUCKET', { fallback: 'product-images' }),
  SUPABASE_FILES_BUCKET: text('SUPABASE_FILES_BUCKET', { fallback: 'product-files' }),
  SIGNED_URL_TTL: integer('SIGNED_URL_TTL', { fallback: 120, min: 10, max: 3600 }),
};

if (!/^\d+\s*[smhd]?$/.test(raw.JWT_EXPIRES_IN)) errors.push('JWT_EXPIRES_IN: например 15m, 12h или 7d');

if (errors.length) {
  console.error(`\n[SYNQ] Некорректная конфигурация окружения (.env):\n${errors.map((m) => `  • ${m}`).join('\n')}\n`);
  process.exit(1);
}

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  corsOrigins: raw.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
  storageConfigured: Boolean(raw.SUPABASE_URL && raw.SUPABASE_SERVICE_ROLE_KEY),
};
