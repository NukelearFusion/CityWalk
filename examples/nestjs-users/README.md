# NestJS Users Lab — перенесённая учебная работа

Это самостоятельный пример нашей работы на NestJS 11 + TypeORM 0.3 + PostgreSQL 17.
Он включён в репозиторий для сохранения кода, тестов и опыта. Это **не backend клиента CityWalk**,
не реализация OpenAPI Trasa и не часть npm-workspaces в `server/`.

Рабочий backend CityWalk остаётся в `server/apps/api` (Express + Prisma).
Объединять их таблицы `users` и выполнять TypeORM-миграции в CityWalk нельзя:
здесь числовой ID и name/email, там строковой ID, displayName, пароль, роли и связи.
Публичное управление пользователями допустимо только как локальная учебная демонстрация.

## Что сохранено

- CRUD `/users`, поиск по имени, пагинация.
- DTO, строгая валидация, ошибки 400/404/409, уникальный email.
- Swagger `/docs`, миграция создания users.
- Модульные, HTTP и PostgreSQL-тесты; отдельная конфигурация CI.
- Lockfile с совместимыми версиями NestJS, Config, Swagger и TypeORM.

## Запуск (Node.js 24.11+, Docker Desktop)

Из корня репозитория:

```bash
cd examples/nestjs-users
npm ci
cp .env.example .env
npm run db:up
npm run db:migrate
npm run db:migrate:test
npm run start:dev
```

Swagger: http://127.0.0.1:4100/docs
API слушает только loopback. PostgreSQL доступна только на 127.0.0.1:5544.
CityWalk продолжает использовать API 4000 и PostgreSQL 5433.
Не направляйте `EXPO_PUBLIC_API_URL` клиента на учебный API.

Compose создаёт `nest_users` и `nest_users_test` при первом запуске пустого тома.
Если том существует, а тестовой базы нет, создайте её один раз:

```bash
docker compose exec postgres createdb -U nest_lab nest_users_test
npm run db:migrate:test
```

## Проверки

```bash
npm test -- --runInBand
DB_DATABASE=nest_users_test npm run test:e2e -- --runInBand
npm run build
```

Все HTTP-тесты запускайте с `DB_DATABASE=nest_users_test`: стандартный app-тест
загружает AppModule. Настоящий DB-тест использует только nest_users_test,
создаёт уникальный email и очищает только собственную запись.
Миграции применяйте к обеим базам после изменения схемы.

```bash
docker compose stop
```

Команда сохраняет данные. Не используйте `down -v`, если данные нужны.

## Ограничения

Авторизации здесь нет. Поиск ILIKE понимает `%` и `_` как шаблонные символы SQL;
это не буквальный поиск и не SQL-инъекция (значение параметризуется TypeORM).
Этот API не публикуется через Render/Netlify и не расширяет контракт CityWalk.
Прежде чем переносить реализацию в основное приложение, согласуйте архитектуру;
переносить стоит принципы тестирования и валидации, а не второй набор аккаунтов.

План интеграции: [docs/integration/next-steps.md](../../docs/integration/next-steps.md).
