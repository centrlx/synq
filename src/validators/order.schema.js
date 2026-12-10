import { limitField, paginationQuery } from './common.js';
import { object, oneOf, optional, string, uuid } from './rules.js';

const STATUSES = ['PENDING', 'PAID', 'CANCELLED'];

// userId в теле НЕ принимается: владелец заказа — всегда пользователь из JWT.
export const createOrderSchema = object({ productId: uuid('Некорректный productId') });

// Оплата: только платёжная система и последние 4 цифры. Поля с полным номером/CVV отклоняются (strict)
export const payOrderSchema = object({
  cardBrand: oneOf(['visa', 'mastercard', 'mir', 'amex', 'unionpay', 'card']),
  cardLast4: string({ patterns: [[/^\d{4}$/, 'Ожидаются последние 4 цифры карты']] }),
});

export const updateOrderStatusSchema = object({ status: oneOf(STATUSES) });

export const myOrdersQuery = object(
  { ...paginationQuery, limit: limitField(20), status: optional(oneOf(STATUSES)) },
  { strict: false },
);

export const ordersQuery = object(
  { ...paginationQuery, limit: limitField(20), status: optional(oneOf(STATUSES)), userId: optional(uuid()) }, // userId — фильтр для администратора
  { strict: false },
);
