# Фронтенду: что сделать сейчас

Работаем от `main`. Сервер готов: авторизация описана в `docs/integration/auth.md`, AI в `docs/integration/tryb-ai.md`.

## AI

На `main` экрана AI в клиенте нет, его нужно сделать:

- функцию запроса `POST /ai/route`;
- экран с перепиской;
- вход на этот экран, например с главной.

Запрос: `{ message, history, city, preferences? }`, где `city` — ID выбранного города, а `history` — предыдущие реплики. Ответ бывает двух видов:

- `{ type: 'question', text, chips }` — вопрос и варианты ответа кнопками;
- `{ type: 'route', text, chips, route }` — маршрут. `route` в той же форме `GeneratedRoute`, что и у обычной генерации, поэтому его можно показывать существующими экранами маршрута.

Ошибки: 503 `AI_UNAVAILABLE` — AI выключен или занят, 429 — слишком часто. `GET /ai/status` говорит, включён ли AI вообще.

## Вход, регистрация, профиль

Экраны уже есть, их не переделывать: `client/src/app/auth/sign-in.tsx`, `client/src/app/auth/sign-up.tsx` и общий `client/src/components/auth/auth-screen.tsx`. Хуки в `client/src/api/account.ts` тоже готовы. Кнопки не работают только потому, что в `client/src/api/legacy.ts` функции `fetchMe`, `signIn`, `register` и `signOut` — заглушки.

1. `client/src/api/legacy.ts` — написать четыре функции:
   - `signIn` → `POST /auth/login` `{ email, password }`;
   - `register` → `POST /auth/register` `{ email, password, displayName }`;
   - `fetchMe` → `GET /auth/me`, при 401 вернуть `null`;
   - `signOut` → `POST /auth/logout`.

   Сервер отдаёт `{ user: {...} }`. Тип `Account` ждёт `role: 'user' | 'admin'` и `emailVerified`, а сервер присылает `role: 'USER'`. Нужно перевести роль в нижний регистр и поставить `emailVerified: true`.
2. `client/src/api/transport.ts`:
   - в `fetch` добавить `credentials: 'include'`, иначе на вебе cookie не сохранится;
   - разрешить относительный адрес `/api/v1`. Сейчас проверка `^https?://` выкинет ошибку на Netlify.
3. Телефон:
   - поставить `expo-secure-store`;
   - при входе и регистрации слать заголовок `X-Session-Transport: bearer`;
   - сохранить `session.token`, передать его в `setAccessToken` (он уже есть в `transport.ts` и сам добавит `Authorization: Bearer`);
   - при старте приложения прочитать токен обратно, при выходе или 401 стереть.
4. `auth-screen.tsx`:
   - при `twoFactor: true` (это только админы) показать сообщение, ошибки `TWO_FACTOR` сервер не присылает;
   - ошибки разбирать по `code`: 401 — неверные данные, 409 — e-mail занят, 400 — поля (подробности в `issues`), 429 — слишком много попыток.
5. Профиль: сейчас это только строка «вошли как» и кнопка «Выйти» на вкладке «Сохранённые» (`client/src/app/(tabs)/saved.tsx`). Если нужен отдельный экран, на сервере для него уже есть:
   - `PATCH /auth/me` — смена имени;
   - `DELETE /auth/me` с `{ password }` — удаление аккаунта;
   - `POST /auth/logout-all` — выйти на всех устройствах;
   - `GET /auth/sessions` — список устройств.
6. Чтобы ходить в настоящий API, выставить `EXPO_PUBLIC_API_MOCK=false` (в `client/.env`, для Netlify в `netlify.toml`). Осторожно: остальные экраны построены по новому контракту из `docs/api/openapi.yaml`, а сервер перешёл на него не везде, поэтому сначала проверить локально.

## Локальный запуск

```bash
cd server && npm install && npm run db:up && npm run db:migrate && npm run db:seed && npm run dev
```

В `client/.env`:

- `EXPO_PUBLIC_API_URL=http://localhost:4000/api/v1`
- `EXPO_PUBLIC_API_MOCK=false`

Для AI на сервере нужен `GEMINI_API_KEY` в `server/apps/api/.env`.
