# Проверки объединения — 2026-11-22

Среда: Node.js 24.11.0, npm 11.6.1, macOS. Зависимости установлены через npm ci
из lockfile отдельно для server и examples/nestjs-users.

| Компонент | Проверка | Результат |
| --- | --- | --- |
| CityWalk server | npm run build | PASS (shared + API, Prisma client generated) |
| CityWalk server | npm run typecheck | PASS |
| CityWalk server | npm run lint | PASS |
| CityWalk server | npm test | PASS, 20 тестов |
| NestJS Users Lab | npm test -- --runInBand | PASS, 20 тестов (11 исходных + 9 проверок изоляции БД) |
| NestJS Users Lab | npm run test:e2e -- users.e2e-spec.ts --runInBand | PASS, 14 HTTP-тестов без PostgreSQL |
| NestJS Users Lab | npm run build | PASS |
| NestJS Users Lab | PostgreSQL integration и app.e2e | НЕ ЗАПУЩЕНЫ: Docker daemon недоступен |
| Client | typecheck/lint/native/web | НЕ ЗАПУЩЕНЫ; клиент не изменялся |
| GitHub Actions | исполнение на GitHub | НЕ ЗАПУЩЕНО; workflows добавлены локально |

Docker info возвращает Cannot connect to the Docker daemon. Попытка открыть
Docker Desktop через macOS завершилась kLSServerCommunicationErr.
Наличие сохранённых DB-тестов и настроенного workflow не означает их успешного прогона
после переноса. Проверка после ручного запуска Docker:

```bash
cd examples/nestjs-users
cp .env.example .env  # только если .env ещё нет
npm run db:up
npm run db:migrate
npm run db:migrate:test
DB_DATABASE=nest_users_test npm run test:e2e -- --runInBand
```

Ожидается 16 HTTP/DB-тестов, если все три набора подключены.
Для существующего тома без nest_users_test сначала создайте базу по README примера.
Никакие существующие контейнеры/тома CityWalk не останавливались и не удалялись.

## Сохранность файлов

До изменений записаны SHA-256 всех 192 исходных файлов.
Удалённых исходных файлов: 0. Из исходных файлов изменены только:

- README.md: добавлен статус интеграции и ссылки, старое содержимое сохранено.
- server/README.md: добавлен статус интеграции, требование Node уточнено до 24.11+ для тестов.

Исходники client/server, Prisma migrations, OpenAPI, старые планы, XLSX, PNG,
render.yaml и netlify.toml сохранены побайтово.
Новые материалы расположены в examples/nestjs-users, docs/integration и .github/workflows.
Исходный /Users/alexn/nestjs-postgres не менялся; личный .env и вложенный дубликат проекта
не переносились. Архив для передачи исключает node_modules, dist, .git, .env и локальные кэши.

## Что не является доказанным результатом

Сервер Express всё ещё не соответствует целевому OpenAPI целиком. Его 20 тестов
проверяют текущую логику, а не все требования revised MVP. Подключение Expo к новому
контракту, миграция auth/Places, живые email/POI/routing providers и deployment остаются
отдельной работой по next-steps.md.
