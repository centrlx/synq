import { object, uuid } from './rules.js';

// В multipart-форме кроме файла передаётся только productId
export const uploadTargetSchema = object(
  { productId: uuid('Передайте корректный productId товара, к которому относится файл') },
  { strict: false },
);

export const productIdParams = object({ productId: uuid('Некорректный productId') }, { strict: false });
