import { limitField, paginationQuery } from './common.js';
import { int, object, oneOf, optional, string } from './rules.js';

const rating = int({ min: 1, max: 5, minMsg: 'Оценка от 1 до 5', maxMsg: 'Оценка от 1 до 5' });
const text = string({ min: 10, max: 2000, minMsg: 'Отзыв должен содержать не менее 10 символов' });

export const createReviewSchema = object({ rating, text });
export const updateReviewSchema = object({ rating: optional(rating), text: optional(text) }, { nonEmpty: true });

export const reviewsQuery = object(
  {
    ...paginationQuery,
    limit: limitField(12, 50),
    rating: optional(int({ coerce: true, min: 1, max: 5 })),
    sort: optional(oneOf(['newest', 'best', 'worst']), 'newest'),
  },
  { strict: false },
);
