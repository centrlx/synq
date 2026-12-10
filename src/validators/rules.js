/**
 * Валидация входных данных без сторонних библиотек.
 *
 * Правило поля — обычная функция: получает значение и возвращает очищенное
 * (обрезанное, приведённое к числу и т. п.) или бросает FieldError с текстом ошибки.
 * object() собирает правила полей в схему с методами safeParse и parse.
 */

export class FieldError extends Error {}

/** Ошибка схемы целиком: список проблем вида { field, message }. */
export class ValidationError extends Error {
  constructor(issues) {
    super(issues.map((i) => `${i.field}: ${i.message}`).join('; '));
    this.issues = issues;
  }
}

const fail = (message) => {
  throw new FieldError(message);
};

// ── Модификаторы ────────────────────────────────────────────────────────────

/** Поле можно не передавать; fallback — значение по умолчанию. */
export function optional(rule, fallback) {
  const wrapped = (v) => (v === undefined ? fallback : rule(v));
  wrapped.optional = true;
  return wrapped;
}

/** Допускает null (например, чтобы снять скидку). */
export const nullable = (rule) => (v) => (v === null ? null : rule(v));

// ── Правила полей ───────────────────────────────────────────────────────────

export function string({ min, max, minMsg, maxMsg, patterns = [], lower = false, trim = true } = {}) {
  return (v) => {
    if (typeof v !== 'string') fail('Ожидается строка');
    let s = trim ? v.trim() : v;
    if (lower) s = s.toLowerCase();
    if (min !== undefined && s.length < min) fail(minMsg ?? (min === 1 ? 'Поле не должно быть пустым' : `Минимум ${min} символов`));
    if (max !== undefined && s.length > max) fail(maxMsg ?? `Максимум ${max} символов`);
    for (const [re, msg] of patterns) if (!re.test(s)) fail(msg);
    return s;
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export const email = () => string({ lower: true, max: 254, patterns: [[EMAIL_RE, 'Некорректный email']] });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
export const uuid = (msg = 'Некорректный идентификатор (ожидается UUID)') => (v) => (isUuid(v) ? v.toLowerCase() : fail(msg));

/** Число; coerce — принять строку из URL («12» → 12). */
export function number({ min, max, int = false, coerce = false, minMsg, maxMsg } = {}) {
  return (v) => {
    let n = v;
    if (coerce && typeof v === 'string' && v.trim() !== '') n = Number(v);
    if (typeof n !== 'number' || !Number.isFinite(n)) fail('Ожидается число');
    if (int && !Number.isInteger(n)) fail('Ожидается целое число');
    if (min !== undefined && n < min) fail(minMsg ?? `Значение должно быть не меньше ${min}`);
    if (max !== undefined && n > max) fail(maxMsg ?? `Значение должно быть не больше ${max}`);
    return n;
  };
}
export const int = (opts = {}) => number({ ...opts, int: true });

export const boolean = () => (v) => (typeof v === 'boolean' ? v : fail('Ожидается true или false'));

export const oneOf = (values, msg) => (v) => (values.includes(v) ? v : fail(msg ?? `Допустимые значения: ${values.join(', ')}`));

/** Дата из строки ISO 8601 или числа миллисекунд. */
export const date = (msg = 'Некорректная дата') => (v) => {
  const d = v instanceof Date ? v : typeof v === 'string' || typeof v === 'number' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : fail(msg);
};

export function array(rule, { max } = {}) {
  return (v) => {
    if (!Array.isArray(v)) fail('Ожидается массив');
    if (max !== undefined && v.length > max) fail(`Не более ${max} элементов`);
    return v.map((item, i) => {
      try {
        return rule(item);
      } catch (err) {
        if (err instanceof FieldError) fail(`Элемент ${i + 1}: ${err.message}`);
        throw err;
      }
    });
  };
}

/** Денежная сумма: число или строка «49.90», не больше 2 знаков после точки → строка «49.90». */
export function money() {
  return (v) => {
    if (typeof v === 'string' && !/^\d+(\.\d{1,2})?$/.test(v.trim())) {
      fail('Цена должна быть числом с не более чем 2 знаками после запятой');
    }
    const n = typeof v === 'string' ? Number(v.trim()) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) fail('Цена должна быть числом');
    if (n < 0) fail('Цена не может быть отрицательной');
    if (n > 99_999_999.99) fail('Слишком большая цена');
    if (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) fail('Не более 2 знаков после запятой');
    return n.toFixed(2);
  };
}

// ── Схема объекта ───────────────────────────────────────────────────────────

/**
 * strict: неизвестные поля — ошибка (защита от mass assignment: role, userId…).
 * nonEmpty: требуется хотя бы одно поле (для PATCH).
 * checks: проверки нескольких полей сразу — [функция(data), сообщение, поле].
 */
export function object(shape, { strict = true, nonEmpty = false, checks = [] } = {}) {
  function run(input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      return { issues: [{ field: '(root)', message: 'Ожидается JSON-объект' }] };
    }
    const issues = [];
    const data = {};

    if (strict) {
      for (const key of Object.keys(input)) {
        if (!Object.hasOwn(shape, key)) issues.push({ field: key, message: 'Недопустимое поле' });
      }
    }
    for (const [key, rule] of Object.entries(shape)) {
      const value = input[key];
      if (value === undefined && !rule.optional) {
        issues.push({ field: key, message: 'Обязательное поле' });
        continue;
      }
      try {
        const clean = rule(value);
        if (clean !== undefined) data[key] = clean;
      } catch (err) {
        if (!(err instanceof FieldError)) throw err;
        issues.push({ field: key, message: err.message });
      }
    }

    if (!issues.length && nonEmpty && Object.keys(data).length === 0) {
      issues.push({ field: '(root)', message: 'Передайте хотя бы одно поле для изменения' });
    }
    if (!issues.length) {
      for (const [check, message, field = '(root)'] of checks) {
        if (!check(data)) issues.push({ field, message });
      }
    }
    return issues.length ? { issues } : { data };
  }

  return {
    shape,
    safeParse(input) {
      const r = run(input);
      return r.issues ? { success: false, issues: r.issues } : { success: true, data: r.data };
    },
    parse(input) {
      const r = run(input);
      if (r.issues) throw new ValidationError(r.issues);
      return r.data;
    },
  };
}
