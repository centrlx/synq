# SYNQ

**REST API и интернет-магазин цифровых товаров для музыкального производства** — VST-плагины, DAW и подписки на сервисы для музыкантов.

Курсовая работа на тему «Разработка REST API для интернет-магазина цифровых товаров для музыкального производства».

**Цель:** спроектировать и реализовать работающее, документированное серверное приложение на Node.js, Express, PostgreSQL и Prisma ORM. В нём должны быть полный CRUD, регистрация и вход, JWT-аутентификация, авторизация по ролям, централизованная обработка ошибок, хранение файлов в Supabase Storage и автотесты.

> **Тестовые данные:** `npm run db:seed` загружает каталог магазина — 3 категории («Плагины», «DAW», «Подписки») и 383 товара с ценами в тенге и обложками ([prisma/data/catalog.json](prisma/data/catalog.json)). Пользователи, заказы и отзывы создаются через API во время работы.

---

## Содержание

1. [Технологии](#технологии)
2. [Архитектура](#архитектура)
3. [Структура директорий](#структура-директорий)
4. [База данных и ER-диаграмма](#база-данных-и-er-диаграмма)
5. [Установка и запуск](#установка-и-запуск)
6. [Supabase Storage](#supabase-storage)
7. [Frontend](#frontend)
8. [Работа с API: JWT, CRUD, роли](#работа-с-api-jwt-crud-роли)
9. [Таблица маршрутов](#таблица-маршрутов)
10. [Документация endpoint'ов](#документация-endpointов) — каждый маршрут с примерами запросов и ответов
11. [Тестирование](#тестирование)
12. [Безопасность](#безопасность)
13. [Документация](#документация)
14. [npm-скрипты](#npm-скрипты)

---

## Технологии

| Слой | Технологии |
|---|---|
| Runtime | Node.js ≥ 20.19 (разработка на 24 LTS), JavaScript ES Modules |
| HTTP | Express 5, Helmet, CORS, express-rate-limit |
| База данных | PostgreSQL 16+, Prisma ORM 7 (драйвер-адаптер `@prisma/adapter-pg`) |
| Аутентификация | JWT (`jsonwebtoken`, HS256), bcrypt |
| Валидация | Zod 4 (русские сообщения об ошибках) |
| Файлы | Supabase Storage (`@supabase/supabase-js`), Multer |
| Тесты | Jest 30, Supertest |
| Frontend | HTML5, CSS3, Vanilla JS (ES-модули), Google Fonts (Onest) |

## Архитектура

```
HTTP-запрос
   │
   ▼
routes/        ← URL, HTTP-метод, цепочка middleware
   │   requireAuth → requireRole → validate (Zod)
   ▼
controllers/   ← разбор req, формирование JSON-ответа { success, data, meta }
   ▼
services/      ← бизнес-логика, транзакции, Prisma, Supabase Storage
   ▼
PostgreSQL / Supabase Storage

Любая ошибка → middleware/errorHandler → { success: false, error: { code, message } }
```

* **routes** — только описание маршрутов и middleware.
* **controllers** — тонкий слой: берут проверенные данные (`req.valid`, `req.user`), вызывают сервис, отдают ответ.
* **services** — вся логика: проверка владельца, переходы статусов, резервирование остатков, мягкое удаление, работа с файлами.
* **middleware** — аутентификация, роли, валидация, загрузка файлов, 404 и централизованная обработка ошибок.
* **config** — загрузка и проверка `.env` (Zod), клиенты Prisma и Supabase.

## Структура директорий

```
synq/
├── prisma/
│   ├── schema.prisma          # модели User, Category, Product, Order, Review
│   ├── migrations/            # SQL-миграции
│   ├── data/catalog.json      # тестовые данные: 3 категории и 383 товара
│   └── seed.js                # загружает каталог; администратор — из ADMIN_* (если заданы)
├── src/
│   ├── app.js                 # Express-приложение (Helmet, CORS, JSON, маршруты, статика)
│   ├── server.js              # запуск, проверка БД, graceful shutdown
│   ├── config/                # env.js, prisma.js, supabase.js
│   ├── routes/                # auth, users, categories, products, reviews, orders, uploads, brands, stats
│   ├── controllers/
│   ├── services/              # бизнес-логика + selects.js (проекции без passwordHash)
│   ├── middleware/            # requireAuth, requireRole, validate, upload, errorHandler, notFound
│   ├── validators/            # Zod-схемы
│   ├── utils/                 # AppError, jwt, pagination, slugify, response
│   └── constants/roles.js
├── frontend/                  # витрина, кабинет и админ-панель (HTML + CSS + JS)
├── tests/                     # Jest + Supertest (временная тестовая БД)
├── docs/                      # openapi.yaml, er-diagram.md, permissions.md, defense.md, manual-data.md
├── scripts/                   # create-admin.js, setup-storage.js, export-catalog.js
├── .env.example
├── prisma.config.ts           # конфигурация Prisma 7 (строка подключения, миграции, сид)
└── jest.config.js
```

## База данных и ER-диаграмма

```mermaid
erDiagram
    USERS ||--o{ ORDERS : "оформляет"
    CATEGORIES ||--o{ PRODUCTS : "содержит"
    PRODUCTS ||--o{ ORDERS : "входит в"
    USERS ||--o{ REVIEWS : "пишет"
    PRODUCTS ||--o{ REVIEWS : "получает"

    USERS {
        uuid id PK
        varchar email UK
        varchar name
        text password_hash "bcrypt"
        enum role "USER | ADMIN"
        timestamp created_at
        timestamp updated_at
    }
    CATEGORIES {
        uuid id PK
        varchar name UK
        varchar slug UK
        varchar description
        timestamp created_at
        timestamp updated_at
    }
    PRODUCTS {
        uuid id PK
        varchar name
        varchar slug UK
        text description
        decimal price "Decimal(10,2), тенге"
        decimal sale_price "цена со скидкой"
        timestamp sale_ends_at "окончание скидки"
        varchar developer
        varchar version
        text_array formats
        text_array platforms
        int stock "NULL = без ограничений"
        text image_url
        text image_path
        text file_path "приватный бакет"
        varchar file_name
        int file_size
        boolean is_active
        int views_count "просмотры для «Самого популярного»"
        uuid category_id FK
        timestamp created_at
        timestamp updated_at
    }
    ORDERS {
        uuid id PK
        uuid user_id FK
        uuid product_id FK
        decimal price_at_purchase "Decimal(10,2)"
        enum status "PENDING | PAID | CANCELLED"
        timestamp paid_at
        varchar payment_ref "номер транзакции"
        varchar card_brand
        varchar card_last4
        timestamp created_at
        timestamp updated_at
    }
    REVIEWS {
        uuid id PK
        uuid user_id FK
        uuid product_id FK
        smallint rating "1–5, CHECK"
        varchar text "до 2000 символов"
        timestamp created_at
        timestamp updated_at
    }
```

| Сущность | Назначение |
|---|---|
| **User** | Покупатель или администратор. `email` уникален, пароль хранится только как bcrypt-хеш, роль по умолчанию `USER`. |
| **Category** | Раздел каталога («Плагины», «DAW», «Подписки»). Уникальные `name` и `slug`. |
| **Product** | Цифровой товар: цена в тенге `Decimal(10,2)`, скидка (`salePrice`, `saleEndsAt`), характеристики (разработчик, версия, форматы, платформы), остаток лицензий `stock`, обложка и приватный файл в Supabase Storage, флаг `isActive` для мягкого удаления. |
| **Review** | Отзыв покупателя: оценка 1–5 и текст. Только после оплаченного заказа, один на товар (`UNIQUE(user_id, product_id)`). |
| **Order** | Покупка одного товара пользователем. Цена фиксируется в `priceAtPurchase`, статус `PENDING → PAID / CANCELLED`. |

Внешние ключи: `products.category_id → categories.id`, `orders.user_id → users.id`, `orders.product_id → products.id` (все с `ON DELETE RESTRICT`), `reviews.user_id → users.id`, `reviews.product_id → products.id` (с `ON DELETE CASCADE`). Подробнее об индексах и решениях — в [docs/er-diagram.md](docs/er-diagram.md).

## Установка и запуск

### 1. Node.js

Нужен Node.js **20.19+** (рекомендуется 24 LTS) и npm.

```bash
# macOS (Homebrew)
brew install node
# Windows / Linux — установщик с https://nodejs.org или nvm
node -v
```

### 2. PostgreSQL

```bash
# macOS
brew install postgresql@18
brew services start postgresql@18
# Ubuntu / Debian
sudo apt install postgresql && sudo systemctl start postgresql
# Windows — установщик EDB: https://www.postgresql.org/download/windows/
```

Создайте рабочую базу. Отдельную тестовую базу создавать не нужно: `npm test` сам создаёт временную базу и удаляет её после прогона.

```bash
createdb synq
```

### 3. Зависимости

```bash
npm install          # также выполняет prisma generate
```

### 4. Файл `.env`

```bash
cp .env.example .env
```

| Переменная | Описание |
|---|---|
| `DATABASE_URL` | Строка подключения к рабочей БД, например `postgresql://user:pass@localhost:5432/synq?schema=public` |
| `TEST_DATABASE_URL` | Адрес **временной** БД для тестов: имя должно оканчиваться на `_test`; база создаётся перед тестами и удаляется после |
| `JWT_SECRET` | Случайная строка ≥ 32 символов: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | Срок жизни токена (`12h`) |
| `CORS_ORIGIN` | Разрешённые origin через запятую |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Проект Supabase (см. ниже); ключ используется только на сервере |
| `SIGNED_URL_TTL` | Время жизни ссылки на скачивание, секунд (по умолчанию 120) |

При ошибке в конфигурации сервер не запустится и покажет, какая переменная некорректна.

### 5. Prisma, миграции и тестовые данные

```bash
npm run db:migrate     # prisma migrate dev — создаёт таблицы
npm run db:seed        # тестовые данные: 3 категории и 383 товара
npm run db:studio      # (необязательно) просмотр БД в браузере
```

Сид можно запускать повторно: уже существующие категории и товары (по `slug`) пропускаются. Обложки — публичные ссылки Supabase Storage, поэтому видны с любого компьютера. Цифровые файлы скачиваются, только если в `.env` указан тот же проект Supabase, куда они были загружены; иначе загрузите свои файлы через админ-панель.

### 6. Администратор

Публичная регистрация выдаёт только роль `USER`. Первого администратора создайте командой:

```bash
npm run admin:create -- --email you@example.com --name "Ваше имя"
```

Пароль вводится скрыто. Если пользователь уже зарегистрировался на сайте, ему просто назначится роль `ADMIN`. Альтернатива — задать в `.env` переменные `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` и выполнить `npm run db:seed`.

Забытый пароль любого пользователя меняется командой (новый пароль вводится скрыто, дважды):

```bash
npm run user:password -- --email you@example.com
```

### 7. Запуск

```bash
npm run dev     # разработка (nodemon)
npm start       # production
```

* API: `http://localhost:4000/api` (проверка — `GET /api/health`)
* Магазин: `http://localhost:4000`

## Supabase Storage

1. Создайте проект на [supabase.com](https://supabase.com).
2. В **Project Settings → API** скопируйте `Project URL` в `SUPABASE_URL`, а `service_role` key — в `SUPABASE_SERVICE_ROLE_KEY`.
3. Создайте бакеты:

```bash
npm run storage:setup
```

| Бакет | Доступ | Содержимое | Ограничения |
|---|---|---|---|
| `product-images` | публичный | Обложки товаров | JPG / PNG / WEBP, ≤ 5 МБ |
| `product-files` | **приватный** | Дистрибутивы и контент | ≤ 50 МБ, разрешённые расширения |

Покупатель никогда не получает прямую ссылку на платный файл. После оплаты `GET /api/orders/:id/download` проверяет владельца и статус и выдаёт подписанную ссылку, которая действует `SIGNED_URL_TTL` секунд.

Без настроенного Supabase магазин работает, но загрузка и скачивание файлов возвращают `503 STORAGE_NOT_CONFIGURED`.

## Frontend

Frontend раздаётся тем же Express-сервером (`frontend/`), отдельный запуск не нужен. Все данные он получает из REST API через Fetch.

| Страница | URL | Доступ |
|---|---|---|
| Главная | `/` | все |
| Каталог (поиск, фильтры, сортировка, пагинация) | `/catalog` | все |
| Товар | `/product?id=<uuid>` | все |
| Бренды: алфавит, поиск, переход в каталог бренда | `/brands` | все |
| Отзывы покупателей: сводка, фильтры, лента | `/reviews` | все |
| Вход / регистрация | `/login`, `/register` | гость |
| Личный кабинет | `/account` | USER, ADMIN |
| Мои заказы и загрузки | `/orders` | USER, ADMIN |
| Админ-панель: обзор, товары, категории, заказы, пользователи | `/admin` | ADMIN |
| Публичная оферта | `/offer` | все |
| Политика конфиденциальности | `/privacy` | все |

Быстрый поиск Spotlight открывается сочетанием ⌘K / Ctrl+K или клавишей «/» на любой странице. Дизайн: чёрно-белая палитра, шрифт Onest, полупрозрачная навигация, генеративные обложки для товаров без изображения, Empty States для пустых разделов. Анимации учитывают `prefers-reduced-motion`.

> **JWT хранится в `localStorage`** — это учебный компромисс. Риск: при XSS вредоносный скрипт сможет прочитать токен. Меры: строгая CSP через Helmet (без inline-скриптов, только собственные скрипты), все данные вставляются через `textContent` (без `innerHTML`), ограниченный срок жизни токена. Более защищённый вариант — httpOnly-cookie с CSRF-токеном.

## Работа с API: JWT, CRUD, роли

```bash
API=http://localhost:4000/api

# Регистрация (роль всегда USER) и вход
curl -s -X POST $API/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"buyer@example.com","name":"Анна","password":"Secret123"}'

TOKEN=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"buyer@example.com","password":"Secret123"}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')

# Использование JWT
curl -s $API/auth/me -H "Authorization: Bearer $TOKEN"
```

CRUD товаров (токен администратора — `ADMIN_TOKEN`):

```bash
# Create
curl -s -X POST $API/products -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"…","description":"…","price":"49.90","categoryId":"<uuid>"}'
# Read
curl -s "$API/products?search=…&category=<slug>&sort=price_asc&page=1&limit=12"
curl -s $API/products/<uuid>
# Update
curl -s -X PATCH $API/products/<uuid> -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"price":"39.90"}'
# Delete (с заказами — архивирование)
curl -s -X DELETE $API/products/<uuid> -H "Authorization: Bearer $ADMIN_TOKEN"
# Связанная выборка
curl -s $API/categories/<uuid>/products
```

Проверка прав:

```bash
curl -s $API/orders/my                                         # без JWT → 401
curl -s $API/users -H "Authorization: Bearer $TOKEN"           # USER → 403
curl -s $API/users -H "Authorization: Bearer $ADMIN_TOKEN"     # ADMIN → 200
```

Полный сценарий демонстрации — в [docs/defense.md](docs/defense.md).

## Таблица маршрутов

| Метод | URL | Назначение | Доступ | Успех | Типичные ошибки |
|---|---|---|---|---|---|
| POST | `/api/auth/register` | Регистрация | guest | 201 | 400, 409, 429 |
| POST | `/api/auth/login` | Вход, выдача JWT | guest | 200 | 400, 401, 429 |
| GET | `/api/auth/me` | Текущий пользователь | user, admin | 200 | 401 |
| GET | `/api/users` | Список пользователей | admin | 200 | 400, 401, 403 |
| GET | `/api/users/:id` | Профиль с заказами | свой / admin | 200 | 400, 401, 403, 404 |
| PATCH | `/api/users/me` | Изменить имя / пароль | user, admin | 200 | 400, 401 |
| PATCH | `/api/users/:id/role` | Назначить роль | admin | 200 | 400, 401, 403, 404, 409 |
| GET | `/api/categories` | Список категорий | все | 200 | — |
| GET | `/api/categories/:id` | Категория | все | 200 | 400, 404 |
| GET | `/api/categories/:id/products` | Категория + товары (связанная выборка) | все | 200 | 400, 404 |
| POST | `/api/categories` | Создать категорию | admin | 201 | 400, 401, 403, 409 |
| PATCH | `/api/categories/:id` | Изменить категорию | admin | 200 | 400, 401, 403, 404, 409 |
| DELETE | `/api/categories/:id` | Удалить пустую категорию | admin | 200 | 400, 401, 403, 404, 409 |
| GET | `/api/products` | Каталог: поиск, фильтры, сортировка, пагинация | все | 200 | 400 |
| GET | `/api/products/:id` | Товар с категорией | все | 200 | 400, 404 |
| POST | `/api/products` | Создать товар | admin | 201 | 400, 401, 403, 404, 409 |
| PATCH | `/api/products/:id` | Изменить товар | admin | 200 | 400, 401, 403, 404, 409 |
| DELETE | `/api/products/:id` | Удалить / архивировать товар | admin | 200 | 400, 401, 403, 404 |
| POST | `/api/products/discounts` | Массовая скидка | admin | 200 | 400, 401, 403, 404 |
| DELETE | `/api/products/discounts` | Снять скидки | admin | 200 | 400, 401, 403 |
| GET | `/api/products/popular` | «Самое популярное» | все | 200 | 400 |
| POST | `/api/products/:id/view` | Учёт просмотра | все | 200 | 400, 404 |
| GET | `/api/products/:id/reviews` | Отзывы товара + сводка | все | 200 | 400, 404 |
| GET | `/api/products/:id/reviews/me` | Может ли пользователь оставить отзыв | user, admin | 200 | 400, 401 |
| POST | `/api/products/:id/reviews` | Оставить отзыв | user, admin (купивший) | 201 | 400, 401, 403, 404, 409 |
| GET | `/api/reviews` | Лента всех отзывов | все | 200 | 400 |
| PATCH | `/api/reviews/:id` | Изменить свой отзыв | автор | 200 | 400, 401, 403, 404 |
| DELETE | `/api/reviews/:id` | Удалить отзыв | автор / admin | 200 | 400, 401, 403, 404 |
| POST | `/api/orders` | Оформить заказ | user, admin | 201 | 400, 401, 404, 409 |
| GET | `/api/orders/my` | Мои заказы | user, admin | 200 | 400, 401 |
| GET | `/api/orders` | Все заказы | admin | 200 | 400, 401, 403 |
| GET | `/api/orders/:id` | Заказ | владелец / admin | 200 | 400, 401, 403, 404 |
| PATCH | `/api/orders/:id/status` | Сменить статус | admin; user — отмена своего | 200 | 400, 401, 403, 404, 409 |
| POST | `/api/orders/:id/pay` | Оплатить заказ | владелец | 200 | 400, 401, 402, 403, 404, 409 |
| GET | `/api/orders/:id/download` | Подписанная ссылка на файл | владелец оплаченного / admin | 200 | 400, 401, 403, 404, 503 |
| POST | `/api/uploads/product-image` | Загрузить обложку | admin | 201 | 400, 401, 403, 404, 413, 503 |
| POST | `/api/uploads/product-file` | Загрузить цифровой файл | admin | 201 | 400, 401, 403, 404, 413, 503 |
| DELETE | `/api/uploads/product-image/:productId` | Удалить обложку | admin | 200 | 400, 401, 403, 404, 503 |
| DELETE | `/api/uploads/product-file/:productId` | Удалить файл | admin | 200 | 400, 401, 403, 404, 503 |
| GET | `/api/brands` | Бренды с количеством товаров | все | 200 | — |
| GET | `/api/stats` | Статистика магазина | admin | 200 | 401, 403 |
| GET | `/api/health` | Состояние API и БД | все | 200 | 500 |

Машиночитаемая спецификация — [docs/openapi.yaml](docs/openapi.yaml).

## Документация endpoint'ов

Примеры ниже — настоящие ответы API, снятые на базе с каталогом из сида (`npm run db:seed`). UUID, даты и токены в вашей базе будут другими; длинные строки сокращены знаком «…».

### Общие правила

* **Базовый URL:** `http://localhost:4000/api`.
* **Формат:** JSON, заголовок `Content-Type: application/json`. Исключение — загрузка файлов: `multipart/form-data`.
* **Авторизация:** заголовок `Authorization: Bearer <accessToken>`. Токен выдают `/auth/register` и `/auth/login`. В примерах — условный токен `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.<payload>.<signature>`.
* **Доступ:** guest — без токена; user — токен с ролью `USER`; admin — токен с ролью `ADMIN`; «все» — с токеном или без.
* **Деньги:** тенге (KZT), строка с двумя знаками: `"2999.00"`.
* **Параметр `:id`** — всегда UUID; иначе ответ `400 VALIDATION_ERROR`.
* **Лишние поля в теле** (`role`, `userId`, `filePath` и т. п.) отклоняются с `400` — защита от mass assignment.
* **Пагинация** списков: query `page` (с 1) и `limit`; в ответе блок `meta`.

Успешный ответ:

```json
{ "success": true, "data": {}, "meta": { "page": 1, "limit": 12, "total": 315, "totalPages": 27 } }
```

Ошибка:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Ошибка валидации входных данных",
    "details": [{ "field": "email", "message": "Некорректный email" }]
  }
}
```

| Статус | Когда | Примеры `error.code` |
|---|---|---|
| 200 | Успешное чтение, изменение, удаление | — |
| 201 | Ресурс создан | — |
| 400 | Невалидные поля или типы, лишние поля, некорректный JSON или UUID | `VALIDATION_ERROR`, `INVALID_JSON`, `INVALID_CURRENT_PASSWORD` |
| 401 | Нет JWT, JWT недействителен или истёк, неверный пароль | `UNAUTHORIZED`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS` |
| 402 | Банк отклонил оплату | `PAYMENT_DECLINED` |
| 403 | Недостаточно прав, чужой ресурс | `FORBIDDEN`, `ORDER_NOT_PAID`, `REVIEW_REQUIRES_PURCHASE` |
| 404 | Ресурс или маршрут не найден | `NOT_FOUND`, `ROUTE_NOT_FOUND`, `CATEGORY_NOT_FOUND` |
| 409 | Конфликт: дубликат, непустая категория, недопустимый переход статуса | `EMAIL_TAKEN`, `SLUG_TAKEN`, `CATEGORY_NOT_EMPTY`, `ALREADY_ORDERED`, `OUT_OF_STOCK` |
| 413 | Слишком большой файл или тело запроса | `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE` |
| 429 | Превышен лимит попыток входа / регистрации | `TOO_MANY_REQUESTS` |
| 500 | Непредвиденная ошибка (без stack trace) | `INTERNAL_ERROR` |
| 502 / 503 | Ошибка Supabase Storage / хранилище не настроено | `STORAGE_ERROR`, `STORAGE_NOT_CONFIGURED` |

---

### Auth

#### POST /api/auth/register

Регистрация покупателя. Роль всегда `USER`, назначить себе `ADMIN` нельзя.

* **Доступ:** guest
* **Заголовки:** `Content-Type: application/json`
* **Тело:** `email` (уникальный), `name` (2–80 символов), `password` (8–72 символа, хотя бы одна буква и одна цифра)

```json
{ "email": "buyer@example.com", "name": "Анна", "password": "Secret123" }
```

* **Ответ 201:**

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
      "email": "buyer@example.com",
      "name": "Анна",
      "role": "USER",
      "createdAt": "2026-12-03T06:16:17.298Z",
      "updatedAt": "2026-12-03T06:16:17.298Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.<payload>.<signature>"
  }
}
```

* **Ошибки:**

```json
// 409 — email уже занят
{ "success": false, "error": { "code": "EMAIL_TAKEN", "message": "Пользователь с таким email уже зарегистрирован" } }
// 400 — попытка передать роль: { ..., "role": "ADMIN" }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "(root)", "message": "Нераспознанный ключ: \"role\"" }] } }
```

Также `400` при некорректных полях, `429` при превышении лимита попыток.

#### POST /api/auth/login

Вход по email и паролю, выдача JWT.

* **Доступ:** guest
* **Заголовки:** `Content-Type: application/json`
* **Тело:**

```json
{ "email": "buyer@example.com", "password": "Secret123" }
```

* **Ответ 200:** такой же, как у регистрации: `{ "success": true, "data": { "user": { … }, "token": "eyJ…" } }`.
* **Ошибки:** `400` — невалидные поля; `401` — неверный email или пароль (ответ одинаковый, чтобы не раскрывать существование email); `429`.

```json
{ "success": false, "error": { "code": "INVALID_CREDENTIALS", "message": "Неверный email или пароль" } }
```

#### GET /api/auth/me

Профиль текущего пользователя.

* **Доступ:** user, admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
    "email": "buyer@example.com",
    "name": "Анна",
    "role": "USER",
    "createdAt": "2026-12-03T06:16:17.298Z",
    "updatedAt": "2026-12-03T06:16:17.298Z",
    "_count": { "orders": 0 }
  }
}
```

* **Ошибки:**

```json
// 401 — нет заголовка Authorization
{ "success": false, "error": { "code": "UNAUTHORIZED", "message": "Требуется авторизация: передайте JWT в заголовке Authorization" } }
// 401 — поддельный токен (истёкший — TOKEN_EXPIRED)
{ "success": false, "error": { "code": "INVALID_TOKEN", "message": "Недействительный токен" } }
```

---

### Users

#### GET /api/users

Список пользователей с количеством заказов.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Query:** `page` (1), `limit` (20, ≤ 100), `search` (имя или email), `role` (`USER` | `ADMIN`)
* **Ответ 200:**

```json
{
  "success": true,
  "data": [
    {
      "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
      "email": "buyer@example.com",
      "name": "Анна",
      "role": "USER",
      "createdAt": "2026-12-03T06:16:17.298Z",
      "updatedAt": "2026-12-03T06:16:17.298Z",
      "_count": { "orders": 2 }
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

* **Ошибки:** `400` — неверные query; `401`; `403` — токен роли `USER`:

```json
{ "success": false, "error": { "code": "FORBIDDEN", "message": "Недостаточно прав для выполнения операции" } }
```

#### GET /api/users/:id

Профиль пользователя и 10 последних заказов — связанная выборка Prisma `select`: `user → orders → product`.

* **Доступ:** admin — любой профиль; user — только свой
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID пользователя
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
    "email": "buyer@example.com",
    "name": "Анна",
    "role": "USER",
    "createdAt": "2026-12-03T06:16:17.298Z",
    "updatedAt": "2026-12-03T06:16:17.298Z",
    "_count": { "orders": 2 },
    "orders": [
      {
        "id": "b5b39727-ed0f-4223-bf8a-d553a0069c5a",
        "status": "PAID",
        "priceAtPurchase": "2999.00",
        "createdAt": "2026-12-03T06:16:18.155Z",
        "product": { "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5", "name": "FabFilter Saturn 2", "slug": "fabfilter-saturn-2" }
      }
    ]
  }
}
```

* **Ошибки:** `400` — не UUID; `401`; `404`; `403` — чужой профиль:

```json
{ "success": false, "error": { "code": "FORBIDDEN", "message": "Просматривать можно только собственный профиль" } }
```

#### PATCH /api/users/me

Изменение своего имени и/или пароля. Для смены пароля нужен текущий пароль.

* **Доступ:** user, admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Тело:** `name` и/или пара `currentPassword` + `newPassword`

```json
{ "name": "Анна Петрова" }
```

```json
{ "currentPassword": "Secret123", "newPassword": "NewSecret456" }
```

* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
    "email": "buyer@example.com",
    "name": "Анна Петрова",
    "role": "USER",
    "createdAt": "2026-12-03T06:16:17.298Z",
    "updatedAt": "2026-12-03T06:16:22.562Z"
  }
}
```

* **Ошибки:** `401`; `400` — пустое тело, лишние поля (`role`, `email`), неверный текущий пароль:

```json
{ "success": false, "error": { "code": "INVALID_CURRENT_PASSWORD", "message": "Текущий пароль указан неверно" } }
```

#### PATCH /api/users/:id/role

Назначение роли пользователю. Единственный способ получить `ADMIN` через API.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID пользователя
* **Тело:**

```json
{ "role": "ADMIN" }
```

* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "id": "5f372b98-ca76-49e8-9318-32a2dd526ad9",
    "email": "manager@example.com",
    "name": "Марат",
    "role": "ADMIN",
    "createdAt": "2026-12-03T06:16:23.068Z",
    "updatedAt": "2026-12-03T06:16:23.072Z"
  }
}
```

* **Ошибки:** `400`, `401`, `403`, `404`; `409` — администратор меняет роль самому себе:

```json
{ "success": false, "error": { "code": "SELF_ROLE_CHANGE", "message": "Нельзя изменить собственную роль" } }
```

---

### Categories

#### GET /api/categories

Все категории с количеством активных товаров.

* **Доступ:** все
* **Ответ 200:**

```json
{
  "success": true,
  "data": [
    {
      "id": "f7d98ca0-a744-45c9-8784-e41dcdf61496",
      "name": "Плагины",
      "slug": "plugins",
      "description": "Инструменты и эффекты для записи, сведения и мастеринга",
      "createdAt": "2026-12-03T06:16:10.798Z",
      "updatedAt": "2026-12-03T06:16:10.798Z",
      "productsCount": 315
    }
  ]
}
```

* **Ошибки:** нет (пустая база — `data: []`).

#### GET /api/categories/:id

* **Доступ:** все
* **Параметры:** `id` — UUID категории
* **Ответ 200:** `{ "success": true, "data": { …категория как в списке, с productsCount… } }`
* **Ошибки:**

```json
// 400 — id не UUID
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "id", "message": "Некорректный идентификатор (ожидается UUID)" }] } }
// 404
{ "success": false, "error": { "code": "NOT_FOUND", "message": "Категория не найдена" } }
```

#### GET /api/categories/:id/products

Связанная выборка: категория и её товары (Prisma `include` с фильтром, сортировкой и пагинацией). Гость видит только активные товары, admin — также архивные.

* **Доступ:** все
* **Параметры:** `id` — UUID категории
* **Query:** `page` (1), `limit` (12, ≤ 100)
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "category": {
      "id": "f7d98ca0-a744-45c9-8784-e41dcdf61496",
      "name": "Плагины",
      "slug": "plugins",
      "description": "Инструменты и эффекты для записи, сведения и мастеринга",
      "createdAt": "2026-12-03T06:16:10.798Z",
      "updatedAt": "2026-12-03T06:16:10.798Z"
    },
    "items": [
      {
        "id": "7d94891f-2852-44d2-82a7-f6abc41432d4",
        "name": "xFer Serum 2",
        "slug": "xfer-serum-2",
        "price": "6499.00",
        "finalPrice": "6499.00",
        "developer": "xFer Records",
        "categoryId": "f7d98ca0-a744-45c9-8784-e41dcdf61496",
        "category": { "id": "f7d98ca0-a744-45c9-8784-e41dcdf61496", "name": "Плагины", "slug": "plugins" }
      }
    ]
  },
  "meta": { "page": 1, "limit": 2, "total": 315, "totalPages": 158 }
}
```

Элементы `items` — полные объекты товара (см. [GET /api/products/:id](#get-apiproductsid)); здесь показаны не все поля.

* **Ошибки:** `400` — не UUID; `404` — категории нет.

#### POST /api/categories

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Тело:** `name` (обязательно, уникально), `slug` (необязательно — формируется транслитерацией), `description` (необязательно)

```json
{ "name": "Сэмплы", "description": "Библиотеки сэмплов и лупов" }
```

* **Ответ 201:**

```json
{
  "success": true,
  "data": {
    "id": "d0797c06-d214-4ae7-ac91-1f93674f30bd",
    "name": "Сэмплы",
    "slug": "semply",
    "description": "Библиотеки сэмплов и лупов",
    "createdAt": "2026-12-03T06:16:18.090Z",
    "updatedAt": "2026-12-03T06:16:18.090Z"
  }
}
```

* **Ошибки:** `400`, `401`, `403`; `409` — такой slug или название уже есть:

```json
{ "success": false, "error": { "code": "SLUG_TAKEN", "message": "Категория со slug «semply» уже существует" } }
```

#### PATCH /api/categories/:id

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID категории
* **Тело:** любые из `name`, `slug`, `description` (хотя бы одно)

```json
{ "description": "Сэмплы, лупы и one-shot" }
```

* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "id": "d0797c06-d214-4ae7-ac91-1f93674f30bd",
    "name": "Сэмплы",
    "slug": "semply",
    "description": "Сэмплы, лупы и one-shot",
    "createdAt": "2026-12-03T06:16:18.090Z",
    "updatedAt": "2026-12-03T06:16:18.096Z"
  }
}
```

* **Ошибки:** `400`, `401`, `403`, `404`, `409` (дубликат slug / названия).

#### DELETE /api/categories/:id

Удаление пустой категории. Категорию с товарами удалить нельзя (внешний ключ `ON DELETE RESTRICT`).

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID категории
* **Ответ 200:**

```json
{ "success": true, "data": { "id": "c90782ad-a0e2-4e40-9b56-95e260e1d29c", "deleted": true } }
```

* **Ошибки:** `400`, `401`, `403`, `404`; `409` — в категории есть товары:

```json
{ "success": false, "error": { "code": "CATEGORY_NOT_EMPTY", "message": "В категории 315 товар(ов). Перенесите или удалите их перед удалением категории" } }
```

---

### Products

#### GET /api/products

Каталог с пагинацией, поиском, фильтрами и сортировкой. Каждый товар включает категорию (Prisma `include`).

* **Доступ:** все
* **Query:**

| Параметр | Тип | По умолчанию | Описание |
|---|---|---|---|
| `page` | int ≥ 1 | 1 | Номер страницы |
| `limit` | 1–100 | 12 | Размер страницы |
| `search` | string | — | Поиск по названию и разработчику, без учёта регистра |
| `category` | UUID или slug | — | Фильтр по категории |
| `developer` | string | — | Бренд, точное совпадение без учёта регистра |
| `platform` | `macOS` \| `Windows` \| `Linux` | — | Фильтр по платформе |
| `minPrice`, `maxPrice` | number | — | Диапазон цены |
| `onSale` | `true` | — | Только товары с действующей скидкой |
| `sort` | `newest` \| `oldest` \| `price_asc` \| `price_desc` \| `name_asc` \| `name_desc` | `newest` | Сортировка |
| `status` | `active` \| `archived` \| `all` | `active` | Только для admin; гостю всегда `active` |

Пример: `GET /api/products?category=plugins&sort=price_asc&limit=2`

* **Ответ 200:**

```json
{
  "success": true,
  "data": [
    {
      "id": "0a903a4e-0988-4b1b-a2a1-c43b9b37cbe0",
      "name": "Dada Life Eternal Return",
      "slug": "dada-life-eternal-return",
      "description": "Dada Life Eternal Return — плагин-эффект от Dada Life для об…",
      "developer": "Dada Life",
      "version": null,
      "formats": [],
      "platforms": [],
      "stock": null,
      "imageUrl": "https://<project>.supabase.co/storage/v1/object/public/product-images/products/…/….png",
      "fileName": "license-dada-life-eternal-return.txt",
      "fileSize": 110,
      "isActive": true,
      "viewsCount": 0,
      "categoryId": "f7d98ca0-a744-45c9-8784-e41dcdf61496",
      "createdAt": "2026-12-03T06:16:10.885Z",
      "updatedAt": "2026-12-03T06:16:10.885Z",
      "category": { "id": "f7d98ca0-a744-45c9-8784-e41dcdf61496", "name": "Плагины", "slug": "plugins" },
      "price": "999.00",
      "hasFile": true,
      "onSale": false,
      "finalPrice": "999.00",
      "discountPercent": 0,
      "salePrice": null,
      "saleEndsAt": null,
      "ratingAvg": 0,
      "reviewsCount": 0
    }
  ],
  "meta": { "page": 1, "limit": 2, "total": 315, "totalPages": 158 }
}
```

* **Ошибки:** `400` — неизвестная сортировка, `minPrice > maxPrice` и т. п.:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "sort", "message": "Неверный вариант: ожидалось одно из \"newest\"|\"oldest\"|…" }] } }
```

#### GET /api/products/:id

Товар с категорией (`include`), рейтингом и итоговой ценой. Архивный товар видит только admin.

* **Доступ:** все
* **Параметры:** `id` — UUID товара
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5",
    "name": "FabFilter Saturn 2",
    "slug": "fabfilter-saturn-2",
    "description": "FabFilter Saturn 2 — плагин-эффект от FabFilter для обработк…",
    "developer": "FabFilter",
    "version": null,
    "formats": ["VST3", "AU", "AAX"],
    "platforms": [],
    "stock": null,
    "imageUrl": "https://<project>.supabase.co/storage/v1/object/public/product-images/products/…/….jpg",
    "fileName": "license-fabfilter-saturn-2.txt",
    "fileSize": 104,
    "isActive": true,
    "viewsCount": 0,
    "categoryId": "f7d98ca0-a744-45c9-8784-e41dcdf61496",
    "createdAt": "2026-12-03T06:16:10.885Z",
    "updatedAt": "2026-12-03T06:16:10.885Z",
    "category": {
      "id": "f7d98ca0-a744-45c9-8784-e41dcdf61496",
      "name": "Плагины",
      "slug": "plugins",
      "description": "Инструменты и эффекты для записи, сведения и мастеринга"
    },
    "price": "2999.00",
    "hasFile": true,
    "onSale": false,
    "finalPrice": "2999.00",
    "discountPercent": 0,
    "salePrice": null,
    "saleEndsAt": null,
    "ratingAvg": 0,
    "reviewsCount": 0
  }
}
```

`stock: null` — без ограничения количества лицензий. Путь к приватному файлу (`filePath`) покупателю не отдаётся, только флаг `hasFile`.

* **Ошибки:** `400` — не UUID; `404` — товара нет или он в архиве (для не-админа).

#### POST /api/products

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Тело:** обязательны `name` (2–120), `description` (10–5000), `price`, `categoryId`; необязательны `slug`, `developer`, `version`, `formats[]`, `platforms[]` (`macOS` | `Windows` | `Linux`), `stock` (int или `null`), `isActive`, `salePrice` (< `price`), `saleEndsAt` (ISO-дата)

```json
{
  "name": "Demo Synth",
  "description": "Виртуальный синтезатор для курсового примера",
  "price": "14999",
  "categoryId": "d0797c06-d214-4ae7-ac91-1f93674f30bd",
  "developer": "SYNQ Lab",
  "version": "1.0.0",
  "formats": ["VST3", "AU"],
  "platforms": ["macOS", "Windows"],
  "stock": 10
}
```

* **Ответ 201** (администратору дополнительно видны `filePath` и `imagePath`):

```json
{
  "success": true,
  "data": {
    "id": "8b497098-dc6f-4f52-96ac-71ad5b9aab1d",
    "name": "Demo Synth",
    "slug": "demo-synth",
    "description": "Виртуальный синтезатор для курсового примера",
    "developer": "SYNQ Lab",
    "version": "1.0.0",
    "formats": ["VST3", "AU"],
    "platforms": ["macOS", "Windows"],
    "stock": 10,
    "imageUrl": null,
    "fileName": null,
    "fileSize": null,
    "isActive": true,
    "viewsCount": 0,
    "categoryId": "d0797c06-d214-4ae7-ac91-1f93674f30bd",
    "createdAt": "2026-12-03T06:16:18.130Z",
    "updatedAt": "2026-12-03T06:16:18.130Z",
    "category": { "id": "d0797c06-d214-4ae7-ac91-1f93674f30bd", "name": "Сэмплы", "slug": "semply" },
    "price": "14999.00",
    "hasFile": false,
    "onSale": false,
    "finalPrice": "14999.00",
    "discountPercent": 0,
    "salePrice": null,
    "saleEndsAt": null,
    "filePath": null,
    "imagePath": null
  }
}
```

* **Ошибки:** `401` — без токена; `403` — роль `USER`; `404 CATEGORY_NOT_FOUND`; `409 SLUG_TAKEN`; `400` — невалидные поля или попытка передать служебное поле:

```json
// { "name": "X", "price": -5 }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "name", "message": "Название должно содержать не менее 2 символов" }, { "field": "description", "message": "Неверный ввод: ожидалось string, получено undefined" }, { "field": "price", "message": "Цена не может быть отрицательной" }, { "field": "categoryId", "message": "Некорректный categoryId" }] } }
// { …, "filePath": "hack" }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "(root)", "message": "Нераспознанный ключ: \"filePath\"" }] } }
```

#### PATCH /api/products/:id

Частичное изменение товара. Сюда же передаётся скидка: `salePrice` (меньше `price`; `null` — снять) и `saleEndsAt` (`null` — бессрочно).

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID товара
* **Тело:** любые поля из POST (хотя бы одно)

```json
{ "price": "12999", "salePrice": "9999" }
```

* **Ответ 200:** полный объект товара, изменённые поля:

```json
{
  "success": true,
  "data": {
    "id": "8b497098-dc6f-4f52-96ac-71ad5b9aab1d",
    "name": "Demo Synth",
    "updatedAt": "2026-12-03T06:16:18.140Z",
    "price": "12999.00",
    "salePrice": "9999.00",
    "saleEndsAt": null,
    "onSale": true,
    "finalPrice": "9999.00",
    "discountPercent": 23
  }
}
```

* **Ошибки:** `401`, `403`, `404`, `409`; `400` — пустое тело, невалидные поля, `salePrice ≥ price`:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "(root)", "message": "Передайте хотя бы одно поле для изменения" }] } }
```

#### DELETE /api/products/:id

Товар без заказов удаляется физически (вместе с файлами в Storage). Товар с заказами переносится в архив (`isActive: false`), чтобы не нарушить историю покупок.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID товара
* **Ответ 200:**

```json
{ "success": true, "data": { "id": "426dee87-a7cd-4b47-be55-bbbed8b34005", "deleted": true, "archived": false } }
```

```json
{ "success": true, "data": { "id": "8b497098-dc6f-4f52-96ac-71ad5b9aab1d", "deleted": false, "archived": true, "reason": "По товару есть заказы — он перенесён в архив" } }
```

* **Ошибки:** `400`, `401`, `403`, `404`.

#### POST /api/products/discounts

Массовая скидка в процентах на категорию или на весь каталог (`categoryId: null`). Цена со скидкой округляется вниз до …499 / …999.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Тело:** `percent` (1–95), `categoryId` (UUID или `null`), `endsAt` (дата или `null`)

```json
{ "percent": 20, "categoryId": "d0797c06-d214-4ae7-ac91-1f93674f30bd", "endsAt": "2026-12-31" }
```

* **Ответ 200:**

```json
{ "success": true, "data": { "updated": 1, "skipped": 0 } }
```

* **Ошибки:** `400` — процент вне 1–95; `401`; `403`; `404 CATEGORY_NOT_FOUND`.

#### DELETE /api/products/discounts

Снять скидки с категории или со всего каталога.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Query:** `categoryId` (UUID, необязательно)
* **Ответ 200:**

```json
{ "success": true, "data": { "cleared": 1 } }
```

* **Ошибки:** `400`, `401`, `403`.

#### GET /api/products/popular

«Самое популярное»: `score = оплаченные заказы × 20 + просмотры`. Товары без покупок и просмотров не попадают.

* **Доступ:** все
* **Query:** `limit` (8, ≤ 24)
* **Ответ 200:** массив товаров (поля как у [GET /api/products/:id](#get-apiproductsid)) с дополнительным `salesCount`:

```json
{
  "success": true,
  "data": [
    {
      "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5",
      "name": "FabFilter Saturn 2",
      "price": "2999.00",
      "finalPrice": "2999.00",
      "viewsCount": 1,
      "salesCount": 1,
      "ratingAvg": 4,
      "reviewsCount": 1
    }
  ]
}
```

* **Ошибки:** `400` — `limit` вне диапазона.

#### POST /api/products/:id/view

Учёт просмотра страницы товара (frontend вызывает один раз за сессию браузера).

* **Доступ:** все
* **Параметры:** `id` — UUID товара
* **Тело:** не требуется
* **Ответ 200:**

```json
{ "success": true, "data": { "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5", "counted": true } }
```

* **Ошибки:** `400`, `404`.

---

### Reviews

Отзыв можно оставить только после оплаченного заказа, один на товар. Публично показывается только имя автора.

#### GET /api/products/:id/reviews

Отзывы товара со сводкой рейтинга.

* **Доступ:** все
* **Параметры:** `id` — UUID товара
* **Query:** `page` (1), `limit` (12, ≤ 50), `rating` (1–5), `sort` (`newest` | `best` | `worst`)
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "e4434a9b-9a40-40da-8a5e-5d4d20f22d6c",
        "userId": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
        "productId": "21b273b9-7a98-45fb-95ce-38202b79d3e5",
        "rating": 5,
        "text": "Отличный синтезатор, звучит мощно.",
        "createdAt": "2026-12-03T06:16:22.526Z",
        "updatedAt": "2026-12-03T06:16:22.526Z",
        "user": { "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb", "name": "Анна" },
        "product": { "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5", "name": "FabFilter Saturn 2", "slug": "fabfilter-saturn-2", "imageUrl": "https://…", "developer": "FabFilter" }
      }
    ],
    "summary": { "average": 5, "count": 1, "distribution": { "1": 0, "2": 0, "3": 0, "4": 0, "5": 1 } }
  },
  "meta": { "page": 1, "limit": 12, "total": 1, "totalPages": 1 }
}
```

* **Ошибки:** `400`, `404`.

#### GET /api/products/:id/reviews/me

Купил ли текущий пользователь товар, может ли оставить отзыв, и его отзыв (если есть).

* **Доступ:** user, admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID товара
* **Ответ 200:**

```json
{ "success": true, "data": { "purchased": true, "canReview": true, "review": null } }
```

* **Ошибки:** `400`, `401`.

#### POST /api/products/:id/reviews

* **Доступ:** user, admin — только купившие товар
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID товара
* **Тело:** `rating` (1–5), `text` (10–2000 символов)

```json
{ "rating": 5, "text": "Отличный синтезатор, звучит мощно." }
```

* **Ответ 201:** созданный отзыв (как элемент `items` выше).
* **Ошибки:** `400`, `401`, `404`;

```json
// 403 — товар не куплен
{ "success": false, "error": { "code": "REVIEW_REQUIRES_PURCHASE", "message": "Оставить отзыв можно только после покупки товара" } }
// 409 — отзыв уже есть
{ "success": false, "error": { "code": "ALREADY_REVIEWED", "message": "Вы уже оставили отзыв на этот товар" } }
```

#### GET /api/reviews

Лента всех отзывов магазина со сводкой — для страницы «Отзывы».

* **Доступ:** все
* **Query:** как у отзывов товара: `page`, `limit`, `rating`, `sort`
* **Ответ 200:** такой же формат, как у [GET /api/products/:id/reviews](#get-apiproductsidreviews).
* **Ошибки:** `400`.

#### PATCH /api/reviews/:id

* **Доступ:** автор отзыва
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID отзыва
* **Тело:** `rating` и/или `text`

```json
{ "rating": 4, "text": "Хороший синтезатор, но требовательный к CPU." }
```

* **Ответ 200:** обновлённый отзыв (`"rating": 4`, новый `text`, новый `updatedAt`).
* **Ошибки:** `400`, `401`, `403` — чужой отзыв, `404`.

#### DELETE /api/reviews/:id

* **Доступ:** автор отзыва или admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID отзыва
* **Ответ 200:**

```json
{ "success": true, "data": { "id": "e4434a9b-9a40-40da-8a5e-5d4d20f22d6c", "deleted": true } }
```

* **Ошибки:** `400`, `401`, `403`, `404`.

---

### Orders

Владелец заказа всегда берётся из JWT (`req.user.id`), цена — из базы. Поле `userId` в теле запроса не принимается.

#### POST /api/orders

Оформление заказа на товар. Статус — `PENDING`; при ограниченном `stock` лицензия резервируется.

* **Доступ:** user, admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Тело:**

```json
{ "productId": "21b273b9-7a98-45fb-95ce-38202b79d3e5" }
```

* **Ответ 201:**

```json
{
  "success": true,
  "data": {
    "id": "b5b39727-ed0f-4223-bf8a-d553a0069c5a",
    "userId": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
    "productId": "21b273b9-7a98-45fb-95ce-38202b79d3e5",
    "priceAtPurchase": "2999.00",
    "status": "PENDING",
    "paidAt": null,
    "paymentRef": null,
    "cardBrand": null,
    "cardLast4": null,
    "createdAt": "2026-12-03T06:16:18.155Z",
    "updatedAt": "2026-12-03T06:16:18.155Z",
    "product": {
      "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5",
      "name": "FabFilter Saturn 2",
      "slug": "fabfilter-saturn-2",
      "imageUrl": "https://…",
      "developer": "FabFilter",
      "isActive": true,
      "fileName": "license-fabfilter-saturn-2.txt",
      "category": { "id": "f7d98ca0-a744-45c9-8784-e41dcdf61496", "name": "Плагины", "slug": "plugins" },
      "price": "2999.00",
      "hasFile": true,
      "finalPrice": "2999.00"
    }
  }
}
```

* **Ошибки:** `401`; `404 PRODUCT_NOT_FOUND`; `409 ALREADY_ORDERED` (товар уже куплен или ждёт оплаты) / `OUT_OF_STOCK`; `400` — попытка передать владельца:

```json
// { "productId": "…", "userId": "00000000-0000-4000-8000-000000000000" }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Ошибка валидации входных данных", "details": [{ "field": "(root)", "message": "Нераспознанный ключ: \"userId\"" }] } }
```

#### GET /api/orders/my

Собственные заказы с товаром и категорией.

* **Доступ:** user, admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Query:** `page` (1), `limit` (20), `status` (`PENDING` | `PAID` | `CANCELLED`)
* **Ответ 200:** `{ "success": true, "data": [ …заказы как в POST /api/orders… ], "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 } }`
* **Ошибки:** `400`; `401` без токена:

```json
{ "success": false, "error": { "code": "UNAUTHORIZED", "message": "Требуется авторизация: передайте JWT в заголовке Authorization" } }
```

#### GET /api/orders

Все заказы магазина с покупателем (`user: { id, name, email }`).

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Query:** `page`, `limit`, `status`, `userId`
* **Ответ 200:**

```json
{
  "success": true,
  "data": [
    {
      "id": "b5b39727-ed0f-4223-bf8a-d553a0069c5a",
      "userId": "799359aa-23b2-4bc8-a295-b4378a5ccbbb",
      "productId": "21b273b9-7a98-45fb-95ce-38202b79d3e5",
      "priceAtPurchase": "2999.00",
      "status": "PAID",
      "paidAt": "2026-12-03T06:16:20.577Z",
      "paymentRef": "SQ-06C3442B2186",
      "cardBrand": "visa",
      "cardLast4": "4242",
      "createdAt": "2026-12-03T06:16:18.155Z",
      "updatedAt": "2026-12-03T06:16:20.579Z",
      "product": { "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5", "name": "FabFilter Saturn 2", "price": "2999.00" },
      "user": { "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb", "name": "Анна", "email": "buyer@example.com" }
    }
  ],
  "meta": { "page": 1, "limit": 5, "total": 1, "totalPages": 1 }
}
```

* **Ошибки:** `400`, `401`, `403` — роль `USER`.

#### GET /api/orders/:id

* **Доступ:** владелец заказа или admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID заказа
* **Ответ 200:** `{ "success": true, "data": { …заказ как в POST /api/orders… } }`
* **Ошибки:** `400`, `401`, `403` — чужой заказ, `404`.

#### PATCH /api/orders/:id/status

Смена статуса. Допустимые переходы: `PENDING → PAID`, `PENDING → CANCELLED`, `PAID → CANCELLED`. Покупатель может только отменить свой неоплаченный заказ. Отмена возвращает лицензию в остаток.

* **Доступ:** admin; user — только `CANCELLED` для своего `PENDING`
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID заказа
* **Тело:**

```json
{ "status": "CANCELLED" }
```

* **Ответ 200:** заказ с новым статусом (`"status": "CANCELLED"`).
* **Ошибки:** `400`, `401`, `403`, `404`; `409` — недопустимый переход:

```json
{ "success": false, "error": { "code": "INVALID_STATUS_TRANSITION", "message": "Переход статуса CANCELLED → PAID недопустим" } }
```

#### POST /api/orders/:id/pay

Оплата заказа банковской картой (эмуляция эквайринга). Номер карты, срок и CVV проверяются в браузере и **на сервер не передаются**: уходят только платёжная система и последние 4 цифры. Карта, оканчивающаяся на `0002`, отклоняется банком.

* **Доступ:** владелец заказа
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: application/json`
* **Параметры:** `id` — UUID заказа
* **Тело:** `cardBrand` (`visa` | `mastercard` | `mir` | `amex` | `unionpay` | `card`), `cardLast4` (4 цифры)

```json
{ "cardBrand": "visa", "cardLast4": "4242" }
```

* **Ответ 200:** заказ со статусом `PAID`:

```json
{
  "success": true,
  "data": {
    "id": "b5b39727-ed0f-4223-bf8a-d553a0069c5a",
    "status": "PAID",
    "priceAtPurchase": "2999.00",
    "paidAt": "2026-12-03T06:16:20.577Z",
    "paymentRef": "SQ-06C3442B2186",
    "cardBrand": "visa",
    "cardLast4": "4242",
    "product": { "id": "21b273b9-7a98-45fb-95ce-38202b79d3e5", "name": "FabFilter Saturn 2" }
  }
}
```

* **Ошибки:** `400` — лишние поля (`cardNumber`, `cvc`); `401`; `403` — чужой заказ; `404`;

```json
// 402 — отказ банка
{ "success": false, "error": { "code": "PAYMENT_DECLINED", "message": "Банк отклонил операцию. Попробуйте другую карту" } }
// 409 — уже оплачен (или ORDER_NOT_PENDING для отменённого)
{ "success": false, "error": { "code": "ALREADY_PAID", "message": "Заказ уже оплачен" } }
```

#### GET /api/orders/:id/download

Краткоживущая подписанная ссылка Supabase Storage на приватный файл товара.

* **Доступ:** владелец оплаченного заказа или admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `id` — UUID заказа
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "url": "https://<project>.supabase.co/storage/v1/object/sign/product-files/products/…/license-fabfilter-saturn-2.txt?token=…",
    "expiresIn": 120,
    "fileName": "license-fabfilter-saturn-2.txt"
  }
}
```

* **Ошибки:** `400`, `401`; `404 FILE_NOT_AVAILABLE`; `503 STORAGE_NOT_CONFIGURED`; `403` — чужой или неоплаченный заказ:

```json
{ "success": false, "error": { "code": "ORDER_NOT_PAID", "message": "Скачивание доступно только после оплаты заказа" } }
```

---

### Uploads (Supabase Storage)

Файл передаётся в поле `file`, товар — в поле `productId` (`multipart/form-data`). Загруженный файл сразу привязывается к товару, предыдущий удаляется из хранилища.

#### POST /api/uploads/product-image

Загрузка обложки в публичный бакет `product-images`. Проверяются расширение, MIME-тип и сигнатура файла.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: multipart/form-data`
* **Тело (form-data):** `productId` — UUID товара; `file` — JPG / PNG / WEBP до 5 МБ

```bash
curl -X POST http://localhost:4000/api/uploads/product-image \
  -H "Authorization: Bearer <accessToken>" \
  -F productId=8b497098-dc6f-4f52-96ac-71ad5b9aab1d -F file=@cover.png
```

* **Ответ 201:** полный объект товара (как в POST /api/products) с заполненной обложкой:

```json
{
  "success": true,
  "data": {
    "id": "8b497098-dc6f-4f52-96ac-71ad5b9aab1d",
    "name": "Demo Synth",
    "imageUrl": "https://<project>.supabase.co/storage/v1/object/public/product-images/products/8b497098-…/….png",
    "imagePath": "products/8b497098-dc6f-4f52-96ac-71ad5b9aab1d/….png"
  }
}
```

* **Ошибки:** `400` (`FILE_REQUIRED`, `INVALID_FILE_TYPE`, `INVALID_FILE_CONTENT`), `401`, `403`, `404`, `413 FILE_TOO_LARGE`, `502 STORAGE_ERROR`, `503 STORAGE_NOT_CONFIGURED`.

#### POST /api/uploads/product-file

Загрузка цифрового файла товара в приватный бакет `product-files`.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`, `Content-Type: multipart/form-data`
* **Тело (form-data):** `productId` — UUID товара; `file` — до 50 МБ, расширения `zip, rar, 7z, dmg, pkg, exe, msi, wav, aif, aiff, flac, mid, midi, fxp, fxb, vital, nmsv, als, flp, logicx, txt`

```bash
curl -X POST http://localhost:4000/api/uploads/product-file \
  -H "Authorization: Bearer <accessToken>" \
  -F productId=8b497098-dc6f-4f52-96ac-71ad5b9aab1d -F file=@distribution.zip
```

* **Ответ 201:**

```json
{
  "success": true,
  "data": {
    "id": "8b497098-dc6f-4f52-96ac-71ad5b9aab1d",
    "name": "Demo Synth",
    "hasFile": true,
    "fileName": "distribution.zip",
    "fileSize": 10485760,
    "filePath": "products/8b497098-dc6f-4f52-96ac-71ad5b9aab1d/…/distribution.zip"
  }
}
```

* **Ошибки:** как у обложки.

#### DELETE /api/uploads/product-image/:productId

#### DELETE /api/uploads/product-file/:productId

Удаление обложки или файла товара из хранилища.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Параметры:** `productId` — UUID товара
* **Ответ 200:** объект товара без обложки (`"imageUrl": null`) или без файла (`"hasFile": false`, `"fileName": null`).
* **Ошибки:** `400`, `401`, `403`, `404` (`IMAGE_NOT_FOUND` / `FILE_NOT_FOUND`), `503`.

---

### Сервисные маршруты

#### GET /api/brands

Бренды (разработчики) активных товаров: количество товаров и до трёх обложек для превью, по алфавиту.

* **Доступ:** все
* **Ответ 200:**

```json
{
  "success": true,
  "data": [
    { "name": "Ableton", "productsCount": 5, "images": ["https://…/product-images/…", "https://…/product-images/…"] }
  ]
}
```

#### GET /api/stats

Статистика магазина — только агрегаты PostgreSQL.

* **Доступ:** admin
* **Заголовки:** `Authorization: Bearer <accessToken>`
* **Ответ 200:**

```json
{
  "success": true,
  "data": {
    "users": { "total": 3, "admins": 2 },
    "categories": { "total": 4 },
    "products": { "active": 384, "archived": 0, "total": 384 },
    "orders": { "PENDING": 0, "PAID": 1, "CANCELLED": 1, "total": 2 },
    "revenue": "2999.00",
    "recentOrders": [
      {
        "id": "385e7286-a1ce-4d34-b3d2-a6466f253fc5",
        "status": "CANCELLED",
        "priceAtPurchase": "12999.00",
        "createdAt": "2026-12-03T06:16:22.499Z",
        "user": { "id": "799359aa-23b2-4bc8-a295-b4378a5ccbbb", "name": "Анна Петрова", "email": "buyer@example.com" },
        "product": { "id": "8b497098-dc6f-4f52-96ac-71ad5b9aab1d", "name": "Demo Synth" }
      }
    ],
    "topProducts": [
      { "productId": "21b273b9-7a98-45fb-95ce-38202b79d3e5", "name": "FabFilter Saturn 2", "sales": 1, "revenue": "2999.00" }
    ]
  }
}
```

* **Ошибки:** `401`, `403`.

#### GET /api/health

Проверка API, подключения к БД и настройки хранилища.

* **Доступ:** все
* **Ответ 200:**

```json
{ "success": true, "data": { "status": "ok", "database": "connected", "storage": "configured" } }
```

* **Ошибки:** `500` — нет связи с БД.

Неизвестный маршрут:

```json
// GET /api/nope → 404
{ "success": false, "error": { "code": "ROUTE_NOT_FOUND", "message": "Маршрут GET /api/nope не найден" } }
```

## Тестирование

```bash
npm test                 # 81 тест, 9 наборов
npm run test:coverage    # с отчётом покрытия
```

Тесты используют **только** временную базу `TEST_DATABASE_URL`: `globalSetup` создаёт её и применяет миграции, наборы очищают таблицы, а `globalTeardown` удаляет базу целиком. Постоянной тестовой базы нет; при совпадении с `DATABASE_URL` или имени без суффикса `_test` запуск прерывается. Supabase в тестах заменяется изолированным in-memory драйвером, поэтому реальное хранилище не используется.

| Файл | Проверяет |
|---|---|
| `auth.test.js` | регистрацию, повторный email (409), попытку регистрации админа, вход, неверный пароль, отсутствующий и поддельный JWT |
| `products.test.js` | список (пустой и с фильтрами), товар по ID, создание, изменение, удаление, запрет для USER (403), mass assignment, связанную выборку |
| `categories.test.js` | полный CRUD категорий, 409 при дубликате slug и при удалении непустой категории |
| `orders.test.js` | создание заказа, «мои заказы», запрет чужих заказов, запрет скачивания неоплаченного, остатки, переходы статусов, мягкое удаление |
| `permissions.test.js` | матрицу guest/user/admin, роли, смену пароля, отсутствие `passwordHash`, загрузку и валидацию файлов |
| `payments.test.js` | оплату владельцем, отказ банка (402), запрет передачи номера карты и CVV, чужой и отменённый заказ |
| `reviews.test.js` | отзыв только после покупки (403), повтор (409), валидацию, сводку рейтинга, права автора и админа, «Самое популярное» |
| `discounts.test.js` | скидку на товар, массовую скидку на категорию и её снятие, фиксацию цены со скидкой в заказе, запрет для USER |
| `brands.test.js` | список брендов и фильтр каталога по разработчику |

## Безопасность

* Пароли — bcrypt (12 раундов); `passwordHash` исключён из всех Prisma-проекций.
* JWT HS256 с фиксированным алгоритмом и `issuer`; роль и существование пользователя проверяются по БД при каждом запросе.
* `requireAuth` / `requireRole`, проверка владельца заказа в сервисном слое.
* Zod `strictObject`: неизвестные поля отклоняются (защита от mass assignment), владелец заказа и цена определяются сервером.
* Helmet (CSP без inline-скриптов), настраиваемый CORS, лимит JSON — 100 КБ, rate limit на `/auth/login` и `/auth/register`.
* Файлы: проверка расширения, MIME и сигнатуры изображения; приватный бакет и подписанные ссылки для платного контента.
* Централизованный `errorHandler`: корректные HTTP-статусы, никаких stack trace в ответах (в development — только `debug`-сообщение).
* `.env`, ключи и `node_modules` исключены через `.gitignore`.

## Документация

| Файл | Содержание |
|---|---|
| [docs/openapi.yaml](docs/openapi.yaml) | OpenAPI 3.0 |
| [docs/er-diagram.md](docs/er-diagram.md) | ER-диаграмма, связи, индексы |
| [docs/permissions.md](docs/permissions.md) | Матрица прав guest / user / admin |
| [docs/manual-data.md](docs/manual-data.md) | Тестовые данные и ручное наполнение каталога |
| [docs/defense.md](docs/defense.md) | Сценарий защиты |

## npm-скрипты

| Команда | Действие |
|---|---|
| `npm run dev` | Сервер с автоперезапуском |
| `npm start` | Production-запуск |
| `npm run db:migrate` | Применить / создать миграции (dev) |
| `npm run db:deploy` | Применить миграции без генерации новых |
| `npm run db:seed` | Загрузить тестовые данные (каталог) и администратора из `ADMIN_*` |
| `npm run catalog:export` | Выгрузить текущий каталог из БД в `prisma/data/catalog.json` |
| `npm run db:studio` | Prisma Studio |
| `npm run admin:create` | Создать администратора / выдать роль ADMIN |
| `npm run user:password` | Сменить пароль пользователя (`-- --email …`, ввод скрыт) |
| `npm run storage:setup` | Создать бакеты Supabase |
| `npm test` | Автотесты |
| `npm run test:coverage` | Автотесты с покрытием |
