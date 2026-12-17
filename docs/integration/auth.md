# Авторизация — серверная часть

Сделана строго по контракту [`docs/api/openapi.yaml`](../api/openapi.yaml) (Swagger: `/api-docs`).
Модуль `server/apps/api/src/modules/auth/`, токены в `server/apps/api/src/lib/tokens.ts`.

## Поток

1. `POST /auth/register` `{ email, password }` → всегда `202 {data:{verificationRequired:true}}`.
   Новый аккаунт создаётся с ролью `user` и неподтверждённой почтой, на почту уходит 6-значный код.
   Для существующего адреса ответ такой же, аккаунт не меняется, код повторно не шлётся.
2. `POST /auth/verify-email` `{ email, code }` → `200 {data:{emailVerified:true}}`. Сессию не выдаёт.
3. `POST /auth/login` `{ email, password }` → `200 {data:{accessToken, refreshToken, tokenType:"Bearer", expiresIn:900, refreshExpiresAt}}`.
4. Запросы с `Authorization: Bearer <accessToken>`; `GET /user/me` → `{data:{id, email, emailVerified:true, role:"user"|"admin"}}`.
5. `POST /auth/refresh` `{ refreshToken }` → новый access-токен, тот же refresh-токен и тот же `refreshExpiresAt`.
6. `POST /auth/logout` `{ refreshToken }` → `204`, закрывает только эту сессию.
7. `POST /auth/change-password` (bearer) `{ currentPassword, newPassword }` → `204`, все токены аккаунта
   перестают работать сразу, включая текущий; нужно войти заново.
8. `POST /auth/resend-verification` `{ email }` → `202`, новый код, старый перестаёт работать.

Cookie, второго фактора, сброса пароля и списка сессий нет — их нет в контракте.
`displayName` при регистрации не принимается; в базе имя берётся из почты до `@`.

## Правила

- Почта обрезается по краям и приводится к нижнему регистру.
- Новый пароль: 12–128 символов, хотя бы один непробельный; классы символов не требуются.
- Код: последний выданный, 10 минут, не больше 5 неудачных попыток, одноразовый.
- Access-токен — JWT на 15 минут. Refresh-токен — случайная строка на 7 дней от входа, в базе хранится
  только SHA-256; как bearer он не принимается.
- Все ответы `/auth/*` и `/user/me`, включая ошибки, с `Cache-Control: no-store`; 401 с `WWW-Authenticate: Bearer`.

## Ошибки

| Ситуация | Статус | `code` |
| --- | --- | --- |
| неверные данные запроса, лишние поля | 400 | `VALIDATION_ERROR` |
| неверный, просроченный или использованный код | 400 | `INVALID_VERIFICATION_CODE` |
| неверный текущий пароль при смене | 400 | `CURRENT_PASSWORD_INVALID` |
| неверная почта/пароль, недействительный токен | 401 | `UNAUTHORIZED` |
| верный пароль, почта не подтверждена | 403 | `EMAIL_NOT_VERIFIED` |
| превышен лимит | 429 | `RATE_LIMITED` + `Retry-After` |

## Лимиты

- Регистрация и повторная отправка (общие): 1 в минуту и 5 в час на почту, 20 в час с IP.
- Подтверждение кода: 10 в минуту с IP.
- Вход: 10 за 15 минут на почту, 30 за 15 минут с IP.
- Refresh и logout: 60 в минуту с IP.
- Смена пароля: 5 за 15 минут на аккаунт, 30 за 15 минут с IP.

Лимиты хранятся в памяти процесса — достаточно для одного инстанса.

## Администраторы

Роль `admin` в ответах — это `ADMIN` и `SUPER_ADMIN` в базе. Админские эндпоинты Places API
(`/admin/places`, `/admin/routes`) принимают тот же access-токен. Аккаунты, созданные до введения
подтверждения почты, миграция `20261217000000_contract_auth` помечает подтверждёнными.

## Тесты

`npm test` в `server/`. `modules/auth/router.test.ts` гоняет приложение по HTTP с примерами запросов
из контракта; база в памяти (`src/test-support/memory-db.ts`), Docker не нужен.
