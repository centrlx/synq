import { limitField, paginationQuery, slugField } from './common.js';
import {
  array, boolean, date, int, money, nullable, number, object, oneOf, optional, string, uuid,
} from './rules.js';

export const PLATFORMS = ['macOS', 'Windows', 'Linux'];
export const SORTS = ['newest', 'oldest', 'price_asc', 'price_desc', 'name_asc', 'name_desc'];

const shortText = (max) => string({ min: 1, max });

// Цена принимается числом или строкой ("49.90"), хранится как Decimal(10,2).
const fields = {
  name: string({ min: 2, max: 120, minMsg: 'Название должно содержать не менее 2 символов' }),
  slug: optional(slugField(140)),
  description: string({ min: 10, max: 5000, minMsg: 'Описание должно содержать не менее 10 символов' }),
  price: money(),
  categoryId: uuid('Некорректный categoryId'),
  developer: optional(nullable(shortText(80))),
  version: optional(nullable(shortText(30))),
  formats: optional(array(shortText(20), { max: 10 })),
  platforms: optional(array(oneOf(PLATFORMS), { max: PLATFORMS.length })),
  stock: optional(nullable(int({ min: 0, max: 1_000_000 }))),
  isActive: optional(boolean()),
  // Скидка: цена со скидкой (null — снять скидку) и дата окончания (null — бессрочно)
  salePrice: optional(nullable(money())),
  saleEndsAt: optional(nullable(date('Некорректная дата окончания скидки'))),
};

const saleBelowPrice = [
  (d) => d.salePrice === undefined || d.salePrice === null || d.price === undefined || Number(d.salePrice) < Number(d.price),
  'Цена со скидкой должна быть меньше обычной цены',
  'salePrice',
];

export const createProductSchema = object(fields, { checks: [saleBelowPrice] });

export const updateProductSchema = object(
  {
    ...fields,
    name: optional(fields.name),
    description: optional(fields.description),
    price: optional(fields.price),
    categoryId: optional(fields.categoryId),
  },
  { nonEmpty: true, checks: [saleBelowPrice] },
);

// Массовая скидка: процент от цены для категории или всего каталога
export const bulkDiscountSchema = object({
  percent: int({ min: 1, max: 95, minMsg: 'Скидка от 1%', maxMsg: 'Скидка не больше 95%' }),
  categoryId: optional(nullable(uuid())),
  endsAt: optional(nullable(date('Некорректная дата окончания'))),
});

export const clearDiscountQuery = object({ categoryId: optional(uuid()) }, { strict: false });

const priceBound = optional(number({ coerce: true, min: 0 }));

export const productsQuery = object(
  {
    ...paginationQuery,
    search: optional(string({ max: 100 })),
    category: optional(string({ max: 100 })), // UUID или slug категории
    sort: optional(oneOf(SORTS), 'newest'),
    minPrice: priceBound,
    maxPrice: priceBound,
    platform: optional(oneOf(PLATFORMS)),
    developer: optional(string({ min: 1, max: 80 })), // бренд (точное совпадение без учёта регистра)
    status: optional(oneOf(['active', 'archived', 'all']), 'active'), // archived/all — только для ADMIN
    onSale: optional(oneOf(['true', 'false'])), // только товары с действующей скидкой
  },
  {
    strict: false,
    checks: [[(q) => q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice, 'minPrice не может быть больше maxPrice', 'minPrice']],
  },
);

export const popularQuery = object({ limit: limitField(8, 24) }, { strict: false });
