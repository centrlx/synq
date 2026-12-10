import { int, object, optional, string, uuid } from './rules.js';

export const idParams = object({ id: uuid() }, { strict: false });

/** Параметры пагинации из URL: строки приводятся к числам. */
export const paginationQuery = {
  page: optional(int({ coerce: true, min: 1 }), 1),
  limit: optional(int({ coerce: true, min: 1, max: 100 }), 12),
};

/** limit с другим значением по умолчанию или максимумом. */
export const limitField = (fallback, max = 100) => optional(int({ coerce: true, min: 1, max }), fallback);

export const slugField = (max = 100) =>
  string({
    min: 2,
    max,
    patterns: [[/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug может содержать только латиницу в нижнем регистре, цифры и дефисы']],
  });
