/**
 * Выгрузка каталога (категории + товары) из рабочей БД в prisma/data/catalog.json.
 * Файл используется сидом (`npm run db:seed`) для воспроизводимого наполнения базы.
 *
 * Запуск: npm run catalog:export
 *
 * Пользователи, заказы и отзывы НЕ выгружаются: это персональные данные.
 * ID сохраняются, потому что пути файлов в Supabase Storage содержат ID товара.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { prisma } from '../src/config/prisma.js';

const OUT = new URL('../prisma/data/catalog.json', import.meta.url);

try {
  const categories = await prisma.category.findMany({
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, slug: true, description: true },
  });

  const products = await prisma.product.findMany({
    orderBy: [{ createdAt: 'asc' }, { slug: 'asc' }],
    select: {
      id: true, name: true, slug: true, description: true,
      price: true, salePrice: true, saleEndsAt: true,
      developer: true, version: true, formats: true, platforms: true, stock: true,
      imageUrl: true, imagePath: true, filePath: true, fileName: true, fileSize: true,
      isActive: true, categoryId: true,
    },
  });

  const data = {
    exportedAt: new Date().toISOString(),
    categories,
    products: products.map((p) => ({
      ...p,
      price: p.price.toString(),
      salePrice: p.salePrice?.toString() ?? null,
    })),
  };

  await mkdir(new URL('.', OUT), { recursive: true });
  await writeFile(OUT, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`[catalog] Выгружено: ${categories.length} категорий, ${products.length} товаров → prisma/data/catalog.json`);
} catch (err) {
  console.error('[catalog] Ошибка:', err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
