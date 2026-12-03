# Сверка экранов и API — 2026-11-25

Проверены запросы client/src/api/client.ts, queries.ts, account.ts, модели domain/plan,
вызывающие их экраны app/(tabs), city/[slug], route/[slug], plan/* и auth-screen.
Это сверка кода и HTTP-запросов, а не визуальная приёмка всех экранов или native-сборки.
Эталон: docs/api/openapi.yaml 1.1.0; реализация Express пока переходная.

| Экран/функция | Текущее поведение | Отличие от контракта | Следующее изменение |
| --- | --- | --- | --- |
| Home / выбор города | cities → `{items}`, featured → `{items}` | `{data}`, отдельный featured не нужен | согласованно заменить cities в API/client, выбор маршрутов делать из публичного списка |
| Explore / city/[slug] | slug, route search/category/time/distance/sort, пагинация | ID, только cityId filter; без пагинации | менять API и клиент вместе; города брать из cached list |
| route/[slug] / itinerary | `{route}`, name/summary/stats, embedded RouteStop | `{data}`, title/shortDescription/statistics, canonical Places + geometry | сначала миграция Places/route schema, затем экран/навигация по ID |
| plan/interests | локальные uppercase enum и MIXED | четыре lowercase category IDs из `/categories` | справочник API добавлен; подключать экран отдельно вместе с новым generator payload |
| plan/* / результат | POST `/routes/plan`, старые ограничения/формат | POST `/route-generator`, required time/intensity, `{data}` | backend generator + provider, затем согласованное переключение клиента |
| Вход/регистрация | displayName, cookies, `/auth/me`, роли USER/ADMIN/SUPER_ADMIN | email verification, bearer/refresh, `/user/me`, user/admin | отдельный auth этап с миграцией сессий и secure storage |
| Saved/favorites | работающие старые account endpoints | исключены из нового MVP | согласовать скрытие/депрекацию; не удалять существующий код молча |

## Выполнен первый этап: справочник категорий

Добавлен анонимный GET `/api/v1/categories` в рабочий Express API:

```json
{"data":[{"id":"sightseeing","name":"Zwiedzanie"},{"id":"food","name":"Jedzenie"},{"id":"entertainment","name":"Rozrywka"},{"id":"nature","name":"Przyroda"}]}
```

Порядок фиксирован, Accept-Language не меняет польский контент. Лишние query-поля
и непустые тела запросов возвращают 400 VALIDATION_ERROR. Ошибка всего запроса
получает path `$` в общем middleware (вместо пустой строки).
Схемы категории/ответа добавлены в @citywalk/shared без изменения старых enum.
Новые HTTP-тесты запускают настоящее createApp на временном loopback-порту,
не требуют PostgreSQL и не используют порт 4000. Для разрешения .js → .ts в тестах
использован уже установленный tsx (`node --import tsx --test`), без новых зависимостей.

Экран интересов пока не подключён к новому endpoint: существующий generator
ожидает старые enum. Раннее переключение одного экрана сломало бы создание маршрута.

## Проверки этапа

- server: build, typecheck, lint — PASS.
- server: 29 тестов PASS, включая 9 новых HTTP-проверок categories.
- Рабочий localhost:4000: GET categories → 200, categories?page=1 → 400.
- Изменений Prisma-схемы, миграций и данных нет.
- UI не редактировался; визуальная/native приёмка не выполнялась.

## Следующий небольшой этап

Список городов: сначала покрыть текущий ответ регрессионным тестом;
затем одновременно обновить backend, клиентский mapper и shared schema на `{data}`.
Обеспечить сортировку name/ID, обработку loading/empty/error и выбор по ID.
Старые `/cities/:slug` пока сохранить для существующих экранов и переключать позже.
Схему БД и seed не переписывать ради одного envelope; решение об исходном наборе
поддерживаемых городов (целевой MVP: Poznań) принимать отдельно.

## Обновление: envelope городов переведён (2026-11-25)

GET cities и клиентский fetchCities теперь используют `{data}`. Имена/ID задают
стабильную сортировку. Legacy-поля (slug/country/routeCount и др.) пока сохранены:
карточки, фильтры и planner продолжают их использовать. Таким образом, первый столбец
таблицы выше описывает исходное состояние, а envelope cities уже исправлен.
API и клиент требуется выкатывать вместе: старый клиент, читающий items, несовместим
с новой обёрткой. Новые HTTP-регрессионные тесты не подключаются к БД (подмена Prisma),
дополнительно проверены реальные fetchCities/fetchCity против запущенной dev-базы.
Это не завершение всей миграции cities: строгие query/body проверки, выбор по ID и
сокращение набора полей до OpenAPI остаются следующими этапами.

## Обновление: выбор города по ID (2026-11-25)

Picker/planner selection хранится по city.id. CityCard открывает URL по ID. useCity
читает общий query cache cities, сохраняя поддержку старых slug bookmarks. Параметр
файла [slug].tsx сохранён для отсутствия конфликтующих Expo dynamic routes; его значение
уже является ID. Данные для старого route filter/generator берутся через derived slug.
Проверены typecheck/lint и реальные запросы всех четырёх городов из dev-базы.
Визуальная приёмка native/web пока не выполнялась.

## Обновление 2026-11-26: routes cityId

Home и city screen фильтруют route list по ID; старый slug адаптер для этих запросов
удалён. Generator ещё использует старый transport. Route list по-прежнему возвращает
items/meta и принимает legacy filters: переход envelope и упрощение Explore будут
следующим согласованным изменением. 39 server-тестов PASS; реальные ID-фильтры всех
4 городов проверены через client fetchRoutes. Client typecheck/lint PASS.

## Обновление 2026-11-26: route list envelope

GET routes и fetchRoutes синхронно переведены на `{data}` без пагинации.
Исходная таблица выше историческая; items/meta и цикл страниц для публичного routes
больше не используются. Существующие фильтры Explore пока поддерживаются, но page/limit
и неизвестные query поля отклоняются. Featured/favorites/detail/plan не затронуты.
45 server-тестов, build/typecheck/lint PASS; client typecheck/lint PASS.
Реальный клиент получил 8 маршрутов одним запросом и проверил все четыре cityId.

## Обновление 2026-11-26: Explore simplified

Explore перешёл на cityId-only browsing, без поиска, категории, длительности,
дистанции и sort controls. Public routes сортируется по name/ID. Проверены 51 server-тест,
build/typecheck/lint, client typecheck/lint и браузерное переключение Poznań/Gdańsk.
Старые записи таблицы и предыдущих этапов являются историей миграции.
Детали/Place transport и геометрия ещё не переведены на целевой контракт.

## Обновление 2026-11-26: details по ID

Маршрутные карточки и itinerary backHref используют ID. API details отдаёт data;
старый slug разрешается как fallback только при отсутствии ID. Draft по ID остаётся 404.
Проверены 56 server-тестов, типы/линтер обоих приложений, сборка сервера,
реальные details 8 маршрутов и браузерный путь detail → stop → detail → map.
Выявлено legacy-расхождение duration и суммы visitMinutes; см. следующий этап плана.

## Обновление 2026-11-26: statistics consistency

Исправлен legacy total: реальные visitMinutes + оценка ходьбы по каждому переходу.
Dzielnica Cesarska теперь 105 + 15 = 120 мин, проверено визуально в браузере.
Summary/detail идентичны, generator согласован. Часы/минуты не округляются до получаса.
62 server-теста и typecheck/lint/build PASS. Данные берутся из stops; текущая БД
не переписывалась и её старая duration колонка больше не является источником public DTO.
Оценки по прямым и 75м/мин явно отмечены: это ещё не реальный walking routing.
