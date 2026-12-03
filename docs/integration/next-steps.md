# План дальнейшей работы CityWalk

Актуальная основа: [MVP scope](../requirements/mvp-scope.md),
[OpenAPI](../api/openapi.yaml), [backend handoff](../handoff/backend-api-handoff.md).
Существующие исторические планы сохранены; при конфликте использовать актуальный контракт.

## 0. Объединение — выполнено локально

- Сохранены client/server/docs и deployment-файлы коллег.
- Учебный NestJS перенесён в examples/nestjs-users, изолирован от CityWalk.
- Добавлены отдельные workflows проверок CityWalk и NestJS и документированная карта расхождений.
- Проверки и ограничения записываются в verification.md.

## 0.1. Первый этап по контракту — 2026-11-25

- Добавлен GET `/api/v1/categories`: четыре категории, польские названия, `{data}`.
- Добавлены shared schemas и 9 HTTP-проверок; server: 29 тестов, build/typecheck/lint PASS.
- Существующие client endpoints не переключались частично: они пока используют legacy API.
- Сверка экранов и следующий шаг: [screen-contract-review.md](screen-contract-review.md).
- Далее: согласованная миграция списка городов (API + client), затем Places/routes/auth.

## 0.2. Согласованный переход списка городов — 2026-11-25

- GET `/api/v1/cities` возвращает `{data}`; fetchCities клиента одновременно обновлён.
- Добавлена сортировка name, затем ID. Существующие поля CityDto и `/cities/:slug`
  сохранены для действующих экранов: это переход envelope, не полное соответствие City OpenAPI.
- Добавлены 4 HTTP-регрессионных теста: data/поля/сортировка, empty, legacy detail, DB error.
- Server: 33 теста, сборка, typecheck/lint PASS. Client: typecheck/lint PASS.
- Реальные клиентские fetchCities/fetchCity проверены против localhost:4000 и PostgreSQL:
  получены 4 города и успешная legacy-карточка выбранного города.
- Визуальный/native прогон не выполнялся. Следующий этап: согласованно перевести выбор
  города и навигацию с slug на ID, затем сократить public City до схемы OpenAPI.

## 0.3. Выбор города по ID — 2026-11-25

- CityProvider хранит selectedId, picker и первый шаг planner выбирают city.id.
- CityCard открывает `/city/<id>`; slug URL поддерживается как legacy fallback.
- useCity выбирает город из общего query cache списка cities, без отдельного details GET.
- Неизвестный ID даёт NotFoundError; загрузка маршрутов отключена до разрешения города.
- Имя файла app/city/[slug].tsx сохранено, но значение URL-сегмента теперь ID (либо старая ссылка).
- Legacy route filters и generator всё ещё получают slug через адаптер из выбранного города.
  Это совместимость текущего API, а не завершённая миграция routes/generator на cityId.
- Client typecheck/lint и production web export PASS (предупреждения CSS ресурсов Leaflet).
- Реальным клиентским кодом проверены 4 города:
  ID/старые ссылки, неизвестный ID, приоритет ID над slug, принадлежность отфильтрованных маршрутов.
- Следующий этап: routes?cityId и новый generator transport, затем удаление legacy City полей.

## 0.4. Фильтр маршрутов по cityId — 2026-11-26

- RouteQuery принимает cityId; API фильтрует по точному FK и status=PUBLISHED.
- Home и city screen передают ID; fixtures также фильтруются по route.city.id.
- Legacy city=slug временно поддержан; city вместе с cityId отклоняется как неоднозначный запрос.
- Добавлены 6 HTTP-тестов. Server: 39 тестов, build/typecheck/lint PASS;
  client: typecheck/lint PASS. Реальные клиентские запросы проверены на 4 городах:
  1/1/5/1 маршрутов, неизвестный ID → пустой список.
- .env.example клиента исправлен: API URL должен включать `/api/v1`.
- Ответ routes всё ещё legacy items/meta; поиск/пагинация временно сохранены.
  Это поэтапная миграция, не полное соответствие OpenAPI routes.
- Дальше: синхронный переход списка маршрутов на `{data}` без пагинации и согласование
  устаревших фильтров Explore с целевым MVP; generator остаётся отдельным этапом.

## 0.5. Список маршрутов без пагинации — 2026-11-26

- GET `/api/v1/routes` возвращает только `{data: RouteSummaryDto[]}` за один запрос.
- Удалены skip/take/count и клиентский цикл страниц. page/limit и неизвестные поля → 400.
- Старые Explore search/category/time/distance/sort и legacy city=slug временно сохранены;
  cityId используется актуальными Home/city screens. Добавлен ID tie-break для сортировки.
- Featured/favorites/details остаются на старых envelopes: их миграция отдельная.
- Server: 45 тестов PASS; build/typecheck/lint PASS. Client typecheck/lint PASS.
- Реальный клиент получил 8 маршрутов из PostgreSQL одним запросом, без page/limit;
  фильтры 4 городов дали 1/1/5/1, неизвестный город — пустой массив.
- Синтетические 65 записей проверены на HTTP-уровне сервера и в клиентском fetchRoutes.
- Визуальная/native приёмка не выполнялась; API и клиент выкатывать одновременно.
- Следующий этап: согласовать и выполнить упрощение Explore (целевой контракт допускает
  только cityId), затем новый RouteSummary/Places/geometry. Смена envelope сама по себе
  не делает весь routes endpoint соответствующим OpenAPI.

## 0.6. Explore и строгий cityId-only query — 2026-11-26

- Explore показывает города и маршруты выбранного города; поиск и старые фильтры
  убраны из экрана. Их переиспользуемые компоненты/файлы сохранены.
- Public GET routes принимает только cityId; q/city/category/time/distance/sort/page/limit
  отклоняются. Сортировка фиксирована по name (legacy title), затем ID.
- Client RouteQuery и fixtures обновлены. Убрана подстановка предыдущего списка при
  переключении города, чтобы не показывать маршруты другого города во время загрузки.
- Обновлены тексты PL/EN. Server: 51 тест, build/typecheck/lint PASS;
  client: typecheck/lint PASS. Реальные запросы 4 городов и fixed ordering проверены.
- В браузере проверен Explore: Poznań → 5, Gdańsk → 1, возврат Poznań → 5.
  Видимые поиск/фильтры отсутствуют. Native-прогон не выполнялся.
- RouteSummary/Places/geometry и детали маршрута остаются legacy; эта работа не
  утверждает полное соответствие всех маршрутов OpenAPI. Следующий этап:
  согласованно перевести маршрутные ссылки и details endpoint со slug на ID,
  сохранив старые ссылки через совместимый переход.

## 0.7. Детали маршрута и навигация по ID — 2026-11-26

- RouteRow открывает `/route/<id>`, ссылки itinerary/map/stop сохраняют ID.
- GET `/api/v1/routes/:identifier` ищет ID, затем опубликованный legacy slug;
  найденный draft ID возвращает 404 без fallback на совпадающий slug.
- Ответ деталей изменён с `{route}` на `{data}` одновременно с fetchRoute.
- Старые bookmark URL продолжают работать; имена файлов Expo [slug] сохранены.
- Server: 56 тестов, build/typecheck/lint PASS; client typecheck/lint PASS.
- Для всех 8 реальных маршрутов ID/slug дали одинаковые details, порядок остановок
  проверен; неизвестный ID → NotFoundError.
- В браузере: карточка Dzielnica Cesarska → ID URL, stop/1 → возврат → map, всё PASS.
  Проверена навигация карты, а не соответствие геометрии реальному walking provider.
- Следующее исправление: статистика. На Dzielnica Cesarska legacy durationMinutes=40,
  но visitMinutes остановок 40+15+15+15+20=105. Нужны отдельные walking/visit/total
  поля и проверка согласованности; нельзя выдавать оценку по прямым за реальный routing.
- Полная миграция Places/geometry и route detail schema OpenAPI ещё не выполнена.

## 0.8. Разделение walking / visits / total — 2026-11-26

- Добавлен estimateRouteTiming: сумма настоящих visitMinutes и оценок переходов.
  Нулевые расстояния не создают фиктивной минуты ходьбы.
- Public/admin/favorite summaries вычисляют статистику из упорядоченных stops;
  detail и list совпадают даже при устаревшем route.durationMinutes в БД.
- durationMinutes сохранён как alias totalDurationMinutes; добавлены
  walkingDurationMinutes/visitDurationMinutes/totalDurationMinutes.
- Детали возвращают walkMinutesFromPrevious, клиент использует эти значения;
  локальный fallback остаётся только для fixtures/старых сохранённых снимков.
- При изменении stops сервис сохраняет корректный total в durationMinutes.
  Seed обновляет total после фактических метаданных; seed в этой сессии НЕ запускался,
  существующие строки не переписывались. Миграция схемы не нужна.
- Generator использует те же walking leg estimates, возвращает три временных поля.
  Старые device-held планы без новых полей поддерживаются через duration alias.
- UI показывает точные часы/минуты вместо округления до получаса, новые подписи PL/EN
  отделяют ходьбу, посещения, total и отмечают приблизительность travel/distance.
- Проверено: 62 server-теста, build/typecheck/lint; client typecheck/lint PASS.
  Настоящие 8 маршрутов + live generated plan: суммы согласованы, list=detail.
  В браузере Dzielnica Cesarska: total 2h, walking 15min, visits 1h45min.
- Ограничение: геометрия всё ещё прямые между stops, а walking — оценка 75м/мин.
  Реальный walking provider и канонические Places ещё не внедрены; не выдавать
  эти данные за provider-verified walking geometry или полное выполнение OpenAPI.
- Следующий этап: подготовить canonical Places и согласованный перенос RouteStop
  без потери существующих данных, затем подключение walking provider.

## 0.9. Place: проверенная expand-миграция — 2026-11-26

- Аудит: 41 остановка / 8 маршрутов; совпавших названий внутри города нет.
- Добавлен isolated Prisma preview: Place, nullable RouteStop.placeId, lossless backfill.
- Все legacy поля/идентификаторы/порядок сохранены; точные дубли объединяются только
  при совпадении города и всех сведений. Спорные варианты остаются отдельными.
- Автоматизирован реальный PostgreSQL rehearsal на отдельных БД, включая rollback.
- Активная схема/API и рабочая база не переключались на Place.
- План и ограничения: [places-migration-plan.md](places-migration-plan.md).
- Следующее: canonical Place API и write cutover/dual-write в тестовой среде,
  затем согласованный rollout. Не считать snapshot Places рабочим источником истины.

## 0.10. Отдельный Places API — 2026-11-26

- Добавлен HTTP prototype `server/scripts/places-preview` на loopback 4050.
- Публичный GET available Place, admin list/get/create/PUT/delete с `{data}` и 204.
- Принимается только preview-база; отдельный краткоживущий Bearer не действует в main.
  Это локальная тестовая авторизация, не реализация целевого login/refresh/verification.
- Строгие поля/типы, completeness по availability, provider identity read-only,
  immutable city, опубликованные зависимости и блокировка удаления ссылочного Place.
- Транзакции Serializable с ограниченными повторами; legacy stop metadata синхронизируется
  в preview, draft stats invalidated. Полный multi-category route union/geometry пока отсутствует.
- 21 реальный HTTP/PostgreSQL тест PASS, отдельный typecheck PASS; main 62 теста,
  build/typecheck/lint PASS. Тесты удаляют только собственные fixture-записи.
- Preview /health и authenticated admin list → 200; main /health → ok.
  Main database: places отсутствует, 41 stop / 8 routes — не мигрирована.
- Запуск/запросы: [server preview README](../../server/scripts/places-preview/README.md).
- Далее: canonical route membership/read-model/category unions и publication/routing
  lifecycle в изолированной среде; затем main auth и скоординированный cutover.

## 0.11. Canonical routes в preview — 2026-11-26

- Добавлены admin routes create/read/list/metadata/stops/unpublish/delete и отдельный
  estimates endpoint. Ответы embed Places, категории выводятся из canonical массивов.
- Полная замена placeIds атомарна, max50, без дублей/других городов. Ошибки 422 с индексом.
- Reorder сохраняет ID старых memberships; повторы того же списка не меняют данные.
  Удаление связи/маршрута не удаляет Place. Пустой draft допустим.
- Безопасные Place edits отражаются в связанных draft/published read models; routing
  changes опубликованных dependencies блокируются. Для draft distance/time обнуляются,
  cost/count пересчитываются; estimates считают фактические canonical visits/cost.
- Добавлены SQL serialization/deadlock retries после обнаруженной гонки двух reorders.
- 40 preview HTTP/DB тестов, typecheck/lint PASS; main 62 теста/build/typecheck PASS.
- Проверен запущенный 4050: Dzielnica Cesarska — 5 canonical stops,
  categories sightseeing+entertainment, visits105/walk15/total120 (estimates).
- geometry/statistics остаются null без walking provider. Legacy published записи
  в admin-preview — миграционный inspection state, не полное соответствие OpenAPI.
  Публичного routed API/publish пока нет. Main4000/клиент/база не переключались.
- Следующий этап: выбрать walking provider и implement geometry + publish readiness
  в preview; затем основной auth/cutover. Не переносить legacy published без геометрии.

## 1. Согласовать одну рабочую архитектуру

Рекомендуется продолжить Express + Prisma: на них уже построена значительная часть продукта.
NestJS оставить учебным примером. Переход на NestJS — отдельная согласованная миграция,
с сохранением всего API/авторизации/данных, а не заменой backend на учебный Users CRUD.
Критерий: команда зафиксировала выбор и назначила владельцев backend/frontend/providers.

## 2. Привести backend к контракту

Порядок небольших PR:

1. Общие DTO/Zod, строгая валидация, `{data}` и коды ошибок по OpenAPI.
   Добавить контрактные тесты; существующие клиенты переключать согласованно.
2. Схема независимых Places, множественных категорий, route membership и геометрии.
   Спроектировать Prisma-миграцию с переносом старых RouteStop, проверить на копии данных.
   Не применять учебную TypeORM-миграцию к CityWalk.
3. Публичные cities/categories/routes/places по ID, только допустимый cityId фильтр.
   Познань как начальное содержимое; отсутствие draft/unavailable в публичных ответах.
4. Регистрация с верификацией почты, login, refresh, logout, change-password, `/user/me`.
   15 минут access, 7 дней refresh без ротации/продления; смена пароля отзывает всё.
   Проверить 401/403, no-store, ограничения запросов и отсутствие утечек существования email.
5. Admin Places, внешний POI search/import, route editing/membership/publication.
   Проверить права, атомарность, повторы импорта и конфликты опубликованных связей.
6. Routing-provider и синхронный route-generator: не менее двух Places,
   бюджет/общее время/интенсивность/исключения, реальные walking geometry/statistics.
   Выбор провайдеров/SMTP и секреты согласовать до live-интеграции.

Критерий: acceptance cases из handoff покрыты тестами настоящего CityWalk API и PostgreSQL.
Существующие лишние маршруты не удалять молча: сначала согласовать exposure/deprecation.

## 3. Переключить клиент на новый контракт

- Генерировать transport-типы из OpenAPI, заменить старые envelopes/slug-переходы.
- Перевести account flow на verification и bearer/secure refresh storage.
- Независимые Places, required budget/time/intensity; убрать старые MIXED/Saved допущения.
- Mapbox отображает геометрию backend, не прямые линии между остановками.
- Проверить на устройстве и web с настоящим API, не только fixtures.

Критерий: анонимный пользователь выбирает город, смотрит маршрут и генерирует прогулку;
подтверждённый аккаунт входит/выходит; admin управляет Places и публикует валидный маршрут.

## 4. Проверки и выпуск

- Перенести подход unit → HTTP → DB из примера в модули основного API.
- CI основного сервера: Prisma migrations на временной БД, тесты auth/Places/routes/generation.
- Клиент: typecheck/lint и smoke на native/web.
- Проверка production CORS/HTTPS/email/provider keys, backup/rollback миграций.
- Обновить DEMO/DEPLOY/README по реализованному поведению, сверить с куратором scope диплома.

Не расширять MVP публичным управлением аккаунтами, пагинацией, favorites, reviews или MFA
только потому, что они встречаются в старом коде или учебном примере.

## Walking provider preview — 2026-11-26

Добавлен bodyless admin POST `/api/v1/admin/routes/:id/walking-preview` в isolated
API4050: OpenRouteService foot-walking, snapshot остановок, проверенная структура
GeoJSON/waypoints, отдельная статистика ходьбы/посещений, timeout и безопасные ошибки.
Нужен серверный ORS_API_KEY. Реальный вызов не проверен: ключ не предоставлен.
Ответ не сохраняется и не публикует маршрут; основной API/клиент не переключены.
49 preview проверок (41 HTTP/DB + 8 adapter), typecheck/lint. Следующий этап:
реальный provider smoke check, persistence + fingerprint и атомарная публикация.


## Persisted preview publication — 2026-11-26

Preview-only миграция добавляет routes.walkingSnapshot. POST admin routes/:id/publish
проверяет готовность, рассчитывает путь вне транзакции и сохраняет snapshot + published
атомарно после повторной проверки fingerprint под блокировками. Смена порядка/данных
во время расчёта ->409; сбой provider не меняет draft. Unpublish сохраняет ещё актуальный
расчёт. GET /api/v1/routes/:id доступен публично только для published с актуальным snapshot;
legacy imported published без пути ->404. Публичного списка пока нет.
58 preview тестов (50 HTTP/DB+8 adapter), typecheck/lint. Реальный provider пока не
проверен без ORS_API_KEY. Main API/клиент/основная БД не переключались.


## Live walking smoke check — 2026-11-26

ORS key configured locally (not committed). Real foot-walking calculation succeeded:
Dzielnica Cesarska, 5 stops, 1488m, walking18min + visits105min =123min,
GeoJSON131points. Report: walking-live-verification.json. Diagnostic only, not persisted
or published. Preview restarted to load key. Next: reviewed Place availability and
publication flow against real provider, then frontend/public-list integration.


## Public canonical list — 2026-11-26

Preview4050 GET /api/v1/routes реализован: optional cityId, strict query,
compact data summaries, стабильная сортировка title/id. List и detail разделяют
проверки публикации, готовности и актуальности snapshot; несовпадение сумм visits/cost
также скрывает маршрут. 63 preview теста, typecheck/lint PASS. Старые пункты про отсутствие
публичного списка выполнены. Следующее: согласованный выбор нового API на клиенте,
CORS и справочники городов, затем проверка Explore со специально проверенными Places.
Основная база/API/client не переключались; импортированные места не включались автоматически.


## Client canonical browse — 2026-11-26

Клиент поддерживает optional EXPO_PUBLIC_BROWSE_API_URL. Только cities/routes/details
и Home suggestions идут на4050; accounts/planner/saved остаются на основном API.
В canonical карточках Favorite скрыт: запись preview IDs в основную базу не разрешена.
Новый adapter переводит embedded Places/statistics в UI-модель, сохраняет все categoryIds
(первый задаёт legacy цвет), не вычисляет приблизительные leg times. Web/native map
получают полную provider geometry и вписывают её в видимую область. Старое поведение
сохраняется, если browse URL не задан. CORS ограничен localhost/127.0.0.1:8081/8082.

Preview GET /cities возвращает города с routeCount только видимых canonical маршрутов;
в копии БД также есть synthetic Preview city из проверки миграции.
64 preview tests PASS +2 client adapter tests PASS, both typecheck/lint PASS.
Browser smoke: localhost8082/explore загрузил города, Poznań и корректное No routes.
Positive route/detail/map browser flow ещё не проверен: reviewed published preview
маршрутов нет. Ничего не публиковалось и Places не включались автоматически.
Main база и API4000 не изменены; client.env не менялся.

Запуск отдельного тестового клиента из client:
EXPO_PUBLIC_BROWSE_API_URL=http://localhost:4050/api/v1 npm run web -- --port 8082
При локальном сбое установки RN DevTools проверенный fallback:
CI=1 EXPO_OFFLINE=1 EXPO_PUBLIC_BROWSE_API_URL=http://localhost:4050/api/v1 npm run web -- --port 8082 --no-dev
В fallback нет hot reload; после правки кода нужен перезапуск.
Следующее: review Places и публикация отдельного тестового маршрута с настоящим
provider, browser list -> detail -> map, затем план полного cutover без смешения
основных saved/favorites с preview IDs.
