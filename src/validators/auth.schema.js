import { paginationQuery, limitField } from './common.js';
import { email, object, oneOf, optional, string } from './rules.js';

/** Пароль: 8–128 символов, хотя бы одна буква и одна цифра. Используется и в scripts/reset-password.js. */
export const passwordRule = string({
  trim: false,
  min: 8,
  max: 128,
  minMsg: 'Пароль должен содержать не менее 8 символов',
  maxMsg: 'Пароль не должен превышать 128 символов',
  patterns: [
    [/[A-Za-zА-Яа-яЁё]/, 'Пароль должен содержать хотя бы одну букву'],
    [/\d/, 'Пароль должен содержать хотя бы одну цифру'],
  ],
});

const name = string({ min: 2, max: 80, minMsg: 'Имя должно содержать не менее 2 символов' });
const ROLES = ['USER', 'ADMIN'];

// Строгие схемы: любые лишние поля (role, id, passwordHash…) отклоняются с 400.
export const registerSchema = object({ email: email(), name, password: passwordRule });

export const loginSchema = object({
  email: email(),
  password: string({ trim: false, min: 1, max: 128, minMsg: 'Введите пароль' }),
});

export const updateMeSchema = object(
  {
    name: optional(name),
    currentPassword: optional(string({ trim: false, min: 1, max: 128 })),
    newPassword: optional(passwordRule),
  },
  {
    nonEmpty: true,
    checks: [[(d) => !d.newPassword || d.currentPassword, 'Для смены пароля укажите текущий пароль', 'currentPassword']],
  },
);

export const updateRoleSchema = object({ role: oneOf(ROLES, 'Роль должна быть USER или ADMIN') });

export const usersQuery = object(
  {
    ...paginationQuery,
    limit: limitField(20),
    search: optional(string({ max: 100 })),
    role: optional(oneOf(ROLES)),
  },
  { strict: false },
);
