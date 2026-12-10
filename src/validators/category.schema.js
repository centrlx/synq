import { slugField } from './common.js';
import { nullable, object, optional, string } from './rules.js';

const name = string({ min: 2, max: 80, minMsg: 'Название должно содержать не менее 2 символов' });
const slug = optional(slugField());
const description = optional(nullable(string({ max: 1000 })));

export const createCategorySchema = object({ name, slug, description });

export const updateCategorySchema = object({ name: optional(name), slug, description }, { nonEmpty: true });
