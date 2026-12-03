/**
 * SYNQ seed — тестовые данные для воспроизводимого запуска.
 *
 * 1. Каталог из prisma/data/catalog.json: 3 категории и 383 товара
 *    (реальный ассортимент магазина, выгружен командой `npm run catalog:export`).
 *    Записи создаются с теми же ID, повторный запуск ничего не дублирует:
 *    уже существующие категории и товары (по slug) пропускаются.
 * 2. Администратор — только если заданы ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD.
 *
 * Пользователи, заказы и отзывы сид не создаёт: покупатель регистрируется через
 * POST /api/auth/register, заказы и отзывы появляются при работе с API.
 *
 * Обложки — публичные ссылки Supabase Storage. Цифровые файлы (filePath) скачиваются,
 * только если в .env указан тот же проект Supabase, куда они были загружены.
 */
import { readFile } from 'node:fs/promises';
import { prisma } from '../src/config/prisma.js';
import { ensureAdmin } from '../scripts/admin-core.js';

const { ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;

async function seedCatalog() {
  const raw = await readFile(new URL('./data/catalog.json', import.meta.url), 'utf8');
  const { categories, products } = JSON.parse(raw);

  const existingCategories = new Set(
    (await prisma.category.findMany({ select: { slug: true } })).map((c) => c.slug),
  );
  const newCategories = categories.filter((c) => !existingCategories.has(c.slug));
  if (newCategories.length) await prisma.category.createMany({ data: newCategories });

  // Товар может ссылаться на категорию, которая уже была в базе под другим ID
  const categoryIdBySlug = new Map(
    (await prisma.category.findMany({ select: { id: true, slug: true } })).map((c) => [c.slug, c.id]),
  );
  const slugByCategoryId = new Map(categories.map((c) => [c.id, c.slug]));

  const existingProducts = new Set(
    (await prisma.product.findMany({ select: { slug: true } })).map((p) => p.slug),
  );
  const newProducts = products
    .filter((p) => !existingProducts.has(p.slug))
    .map((p) => ({
      ...p,
      saleEndsAt: p.saleEndsAt ? new Date(p.saleEndsAt) : null,
      categoryId: categoryIdBySlug.get(slugByCategoryId.get(p.categoryId)),
    }));
  if (newProducts.length) await prisma.product.createMany({ data: newProducts, skipDuplicates: true });

  console.log(
    `[seed] Категории: +${newCategories.length} (всего в файле ${categories.length}); ` +
      `товары: +${newProducts.length} (всего в файле ${products.length}).`,
  );
}

try {
  await seedCatalog();

  if (ADMIN_EMAIL && ADMIN_NAME && ADMIN_PASSWORD) {
    const { user, created } = await ensureAdmin({ email: ADMIN_EMAIL, name: ADMIN_NAME, password: ADMIN_PASSWORD });
    console.log(created ? `[seed] Создан администратор ${user.email}` : `[seed] ${user.email} уже существует — роль ADMIN подтверждена`);
  } else {
    console.log('[seed] ADMIN_EMAIL / ADMIN_NAME / ADMIN_PASSWORD не заданы — администратор не создан (npm run admin:create).');
  }
} catch (err) {
  console.error('[seed] Ошибка:', err.issues ?? err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
