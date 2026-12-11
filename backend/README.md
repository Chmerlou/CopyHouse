# CopyHouse

Веб-платформа-агрегатор печати. Бэкенд на NestJS и JavaScript, контракт `openapi.yaml` версии 2.0.0. Деньги в копейках. Роли: `CLIENT`, `PrintProvider`, `ADMIN`.

Исходники лежат в `backend/src` и написаны на JavaScript. При сборке Nest прогоняет их через компилятор: декораторы вроде `@Controller` и `@Get` сам Node не понимает. TypeScript писать не нужно.

## Что нужно

- Docker и Docker Compose
- Для локальной разработки без контейнера API: Node.js 22+

Образ API собран на `node:22-bookworm-slim` и содержит `libreoffice-writer`. DOCX превращается в PDF командой `soffice` внутри этого образа, отдельного контейнера конвертера нет. На преобразование даётся 20 секунд.

## Поднять всё одной командой

Из корня репозитория:

```bash
docker compose up --build
```

API: http://localhost:3000/api/health

Ожидаемый ответ: `{"status":"ok"}`. Swagger: http://localhost:3000/api/docs. При старте контейнер применяет миграции Prisma и сид.

Сокет статусов: `http://localhost:3000/realtime`. Токен передаётся в `handshake.auth.token`. Клиент шлёт событие `subscribe`.

## Учётки сида

Пароль у всех: `StrongPass1`. Город: Калуга.

| Email | Роль |
|---|---|
| `client@copyhouse.local` | `CLIENT` |
| `provider@copyhouse.local` | `PrintProvider` |
| `admin@copyhouse.local` | `ADMIN` |

В Калуге пять точек уже со статусом `APPROVED` и `isActive: true`. Переплёт в сиде: `GLUE` 15000 и `SPIRAL` 20000, оба включены. Повторный сид не плодит записи: `npx prisma db seed` в `backend/`.

## Живые ручки

- `POST /api/auth/register` — создаёт `CLIENT` или `PrintProvider`, токен не выдаёт
- `POST /api/auth/login` — JWT на 7 дней, в токене версия сессии
- `POST /api/auth/logout` — увеличивает `token_version`, старые токены и сокеты перестают приниматься
- `GET /api/auth/me` и `PATCH /api/auth/me` — профиль и город
- `GET /api/print-points?city=Калуга` — каталог, цены и рейтинг. С токеном город берётся из профиля
- `POST /api/documents` — PDF и DOCX до 50 МБ, JPEG и PNG до 15 МБ. В ответе `sourceFormat`, `pageCount` и `pageCountStatus`. Ключей хранения в JSON нет
- `GET /api/documents/{id}/file` — клиент скачивает исходник, точка после оплаты скачивает PDF
- `POST /api/quotes` — расчёт на 15 минут. `bindingType` необязателен: нет поля или `null` — без переплёта, `GLUE` или `SPIRAL` — одна услуга на весь заказ
- `POST /api/orders` — заказ со снимком цены. Тело: `quoteId` и `printPointId`. Заголовок `Idempotency-Key` обязателен
- `POST /api/orders/{id}/pay` — тестовая оплата `SUCCESS` или `FAILURE`
- `POST /api/orders/{id}/cancel` — клиент отменяет только `CREATED`
- `GET /api/point/orders` и действия `start`, `ready`, `issue`, `cancel` — кабинет точки. Свой неоплаченный заказ точка не видит
- `POST /api/orders/{id}/reviews` — один отзыв владельца после `ISSUED`
- `GET /api/print-points/{id}/reviews` — публичный список. Чужой город даёт 404
- `POST /api/print-points`, `GET /api/print-points/mine`, правка заявки и тарифов
- `POST /api/admin/print-points/{id}/approve`, `reject` и выключение точки — только `ADMIN`

Сокет не дублирует одно и то же JSON комнате. Клиент и точка получают свои объекты. Код выдачи есть только у клиента в `READY` и `ISSUED`. Переход в `READY` пишет одну строку письма-заглушки и шлёт клиенту `notification.ready`. SMTP не вызывается.

Опрос `GET` раз в 3 секунды и запасной путь DOCX больше 25 МБ выключены: отдельного письменного включения нет.

## Локальный запуск API

Поднять только базу:

```bash
docker compose up postgres -d
```

Дальше в `backend/`:

```bash
copy .env.example .env
npm ci
npx prisma migrate dev
npx prisma db seed
npm run start:dev
```

Локальный процесс найдёт `soffice`, только если LibreOffice установлен и доступен в `PATH`. В контейнере он уже есть.

## Проверки

```bash
cd backend
npm run lint
npm test
```

## Сценарий в Swagger

Открыть http://localhost:3000/api/docs. Учётки сида, пароль `StrongPass1`.

1. `POST /auth/login` как `client@copyhouse.local`. Скопировать `accessToken` в Authorize.
2. `POST /documents` — PDF, DOCX, JPEG или PNG. Сохранить `id` и `pageCount`.
3. `POST /quotes` с этим документом, `colorMode=BW`, `copies=1`. При необходимости передать `bindingType=GLUE`.
4. `POST /orders` с `quoteId`, `printPointId` выбранной точки и заголовком `Idempotency-Key` в виде UUID.
5. `POST /orders/{orderId}/pay` с `{ "outcome": "SUCCESS" }`. Статус становится `PAID`.
6. Войти как `provider@copyhouse.local`.
7. `POST /point/orders/{orderId}/start`, затем `POST /point/orders/{orderId}/ready`.
8. Войти клиентом и открыть `GET /orders/{orderId}`. Там код из 6 цифр.
9. Войти владельцем и вызвать `POST /point/orders/{orderId}/issue` с этим кодом. Статус `ISSUED`.
10. Клиент вызывает `POST /orders/{orderId}/reviews` с оценкой от 1 до 5.
11. `admin@copyhouse.local` нужен для одобрения новой точки. Пять точек сида уже одобрены.

## Схема базы

Источник полей — `openapi.yaml`. Каталог `uploads` предусмотрен томом Docker.

- `users` — email, хэш пароля, город, роль и `token_version`.
- `documents` — исходный ключ, ключ PDF для печати, формат, размер и число страниц. Для PDF оба ключа указывают на одни байты.
- `print_points` — город, адрес, ставки, комиссия, статус и сумма оценок `rating_sum` / `rating_count`.
- `binding_types` — код, цена в копейках и флаг активности.
- `quotes` и `quote_offers` — расчёт на 15 минут, переплёт и `print_subtotal`.
- `orders` — снимок цены, переплёт и `revision`. Ревизия растёт при смене статуса заказа или платежа.
- `payments` — мок-оплата, один платёж на заказ, включая возврат `REFUNDED`.
- `reviews` — одна оценка на заказ.
- `notifications` — одна строка письма на заказ и тип `READY`.
- `order_events` — ревизия вместе со сменой статуса.
- `idempotency_records` — ключ создания заказа на 24 часа. После отказа ключ можно использовать снова.

Клиент платит печать плюс переплёт. Комиссия считается от этой суммы и к чеку не прибавляется. В сиде ставка комиссии равна нулю.

Что осталось на следующий спринт, записано в `docs/sprint-3-backlog.md`.
