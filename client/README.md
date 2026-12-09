# CityWalk — mobile app

Aplikacja mobilna z gotowymi trasami spacerowymi po miastach.
React Native (Expo), iOS + Android, jeden kod źródłowy.

## Wymagania

- Node.js 22.13+.
- Development build Trasy na telefonie lub emulatorze. Natywnego Mapbox nie ma w Expo Go.
- Do lokalnego budowania: Xcode i CocoaPods dla iOS lub Android Studio, Android SDK i JDK dla Androida. Alternatywnie użyj istniejącego profilu EAS `development`.

## Uruchomienie

```bash
npm install
cp .env.example .env
# Ustaw w .env publiczny EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN (pk...).
npm run ios        # albo npm run android — buduje własny development client
npm start
```

Otwórz serwer Metro we własnym development buildzie. Na fizycznym telefonie komputer i telefon muszą być w tej samej sieci. Po dodaniu lub aktualizacji natywnej biblioteki przebuduj development client.

Dodatkowe komendy:

```bash
npm run android     # lokalny development build i uruchomienie na urządzeniu / emulatorze
npm run web         # przeglądarka, mapa Leaflet + OpenStreetMap
npm run typecheck   # kontrola typów
npm run lint
npm run test:api
npm run test:maps
npm run test:frontend # lokalne zapisywanie, usuwanie i odtwarzanie tras
```

## Struktura projektu

```
src/
├── app/                  # ekrany — routing plikowy (expo-router)
│   ├── (tabs)/           # start, odkrywanie i zapisane trasy
│   ├── city/[slug].tsx   # trasy w wybranym mieście
│   └── route/[routeId]/index.tsx  # szczegóły trasy: opis, statystyki, mapa, punkty
├── api/                  # warstwa danych: REST API lub dane testowe
├── components/           # komponenty współdzielone
│   └── ui/               # prymitywy: Text, Card, Chip, Button, Screen
├── theme/                # tokeny designu — kolory, odstępy, typografia
├── i18n/                 # tłumaczenia PL / EN
├── lib/                  # walidacja map, nawigacja, formatowanie
└── types/                # model domenowy (kontrakt z API)
```

### Zasady, które trzymają projekt w ryzach

- **Żaden ekran nie zawiera na sztywno koloru ani wartości w pikselach.** Wszystko pochodzi z `src/theme/tokens.ts`, dzięki czemu odstępy i kontrasty są spójne. Zatwierdzony projekt używa jasnego motywu.
- **Teksty nie są wpisywane w komponentach.** Katalog `src/i18n` wymusza komplet kluczy w każdym języku — brakujące tłumaczenie to błąd kompilacji, a nie pusta etykieta w aplikacji.
- **Ekrany nie wiedzą, skąd pochodzą dane.** Korzystają z hooków w `src/api/queries.ts`; podmiana danych testowych na prawdziwe API nie wymaga zmian w żadnym ekranie.

## Dane

Skopiuj `.env.example` do `.env`. `EXPO_PUBLIC_API_MOCK=true` jawnie włącza dane testowe Poznania dla sześciu publicznych operacji. Geometrie i statystyki są przykładowymi danymi, niezweryfikowanymi przez dostawcę tras. Generator wybiera spośród czterech kompletnych, stałych przykładów: Stare Miasto, Plac Wolności i Zamek, rogale i kawa oraz parki. Nie implementuje algorytmu planowania. `maxMinutes: 30` zwraca `422 NO_FEASIBLE_ROUTE`. Przykład kulinarny wymaga co najmniej 95 zł i 105 minut; parki wymagają intensywności medium lub high.

Aby podłączyć backend zgodny z `docs/api/openapi.yaml`, ustaw `EXPO_PUBLIC_API_MOCK=false` oraz absolutny `EXPO_PUBLIC_API_URL`, np. `http://192.168.0.10:4000/api/v1` (adres komputera w sieci LAN, nie `localhost`). Brak URL nie włącza mocków. Po zmianie `.env` uruchom `npx expo start -c`.

`npm run api:generate` odtwarza `src/api/generated.ts` z OpenAPI. Nie edytuj tego pliku ręcznie. `npm run test:api` sprawdza transport i mocki bez uruchamiania Expo. Aplikacja używa TypeScript 5.9 zgodnego z peer dependency generatora; instalacja `npm install` / `npm ci` nie wymaga `--legacy-peer-deps`. TypeScript jest jawnym wyjątkiem w `expo.install.exclude`, ponieważ Expo rekomenduje 6.0, a `openapi-typescript` 7.13 deklaruje wsparcie 5.x. Weryfikuj ten wyjątek przez typecheck, generowanie typów i testy.

Netlify Deploy Preview używa `client/` jako katalogu bazowego, eksportuje web do `client/dist` i ustawia `EXPO_PUBLIC_API_MOCK=true` w kontekście `deploy-preview`. Nie wymaga URL backendu ani tokenu Mapbox. Pliki `.env` nie są częścią wdrożenia; konfiguracja preview jest zapisana w głównym `netlify.toml`. Zmiany `package.json` i `package-lock.json` z TypeScript 5.9 muszą trafić razem do wdrażanej rewizji — samo ponowienie starego deploya nadal użyje TypeScript 6. Produkcyjne API bez mocków wymaga absolutnego URL; obecne `/api/v1` w ogólnej konfiguracji Netlify nie spełnia walidacji klienta i wymaga osobnego ustawienia przed podłączeniem produkcji.

Zależności Expo aktualizuj razem przez `npx expo install --fix`, a następnie `npx expo-doctor`. Samo `npm install expo@latest` nie aktualizuje pozostałych pakietów SDK. Po zgodnych poprawkach `npm audit fix` pozostają trzy zgłoszenia moderate w łańcuchu Expo → fingerprint → minimatch. Obecna propozycja `npm audit fix --force` cofa Expo do SDK 52 i nie jest zgodną poprawką dla tego projektu.

`src/api/client.ts` zwraca typy transportowe. Przeglądanie tras korzysta bezpośrednio z wygenerowanych typów; `presentation.ts` zachowuje tylko adapter miast. Generator używa bezpośrednio `GenerateRouteRequest` i `GeneratedRoute`: kontrakt dopuszcza 1–4 kategorie, całkowity budżet 0–100000 PLN na osobę, 30–720 minut i intensywność low/medium/high. „Wygeneruj ponownie” używa ostatnich udanych preferencji i opcjonalnie wyklucza obecne miejsca przez `excludePlaceIds`. Niepowodzenie zachowuje obecną trasę. Preferencje i ostatni wynik są przechowywane lokalnie pod nowymi kluczami v2; stare struktury planera nie są odczytywane. Szczegóły miejsca są niezależne od trasy: `/place/{placeId}` wywołuje `GET /places/{placeId}`. Lista punktów i mapa korzystają z miejsc osadzonych w trasie, bez osobnych zapytań dla każdego punktu. Filtry poza `cityId` działają lokalnie. Brakujące w kontrakcie liczniki miast i daty publikacji nie są wymyślane. Stare sesje cookie i ulubione na serwerze pozostają niepodłączone; jawnie zapisane trasy są przechowywane lokalnie (patrz niżej). `setAccessToken(token)` ustawia token Bearer wyłącznie w pamięci; pełne logowanie i odświeżanie sesji pozostają poza zakresem.

Podgląd w przeglądarce (`npm run web`) działa na porcie 8081, więc ten adres musi być dodany do `CORS_ORIGINS` w `server/apps/api/.env`.

## Mapa

Natywne iOS/Android używają `@rnmapbox/maps` 10.3.19 z Mapbox SDK v11 i pluginem Expo w `app.json`. Biblioteka deklaruje React Native 0.79+; aplikacja używa Expo SDK 58 / React Native 0.88.1 z New Architecture. Web pozostaje przy Leaflet i kafelkach OpenStreetMap. [Instrukcja biblioteki](https://rnmapbox.github.io/docs/install) i [development buildy Expo](https://docs.expo.dev/develop/development-builds/introduction/).

W `.env` ustaw `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=pk...`. Potrzebny jest działający publiczny token Mapbox umożliwiający odczyt stylów, fontów i kafelków w aplikacji natywnej. Tokeny ograniczone wyłącznie do domen WWW mogą nie działać na telefonie. Wartość trafia do publicznego bundla JavaScript. Tokenów `sk...` nie umieszczaj w aplikacji ani `app.json`. Wybrany SDK v11 nie wymaga sekretnego tokenu do standardowego pobierania zależności. Web nie potrzebuje tokenu Mapbox.

Obie mapy otrzymują wyłącznie backendowy GeoJSON `LineString` (`[longitude, latitude]`) i osobne uporządkowane znaczniki Places. Dopasowanie kamery uwzględnia całą geometrię, znaczniki oraz nakładki interfejsu. Frontend nie łączy punktów w zastępczą ścieżkę ani nie oblicza dystansu/czasu. Kliknięcie znacznika wybiera punkt, przycisk lokalizacji kadruje trasę, a kliknięcie nazwy punktu otwiera niezależne szczegóły Place.

Brak geometrii lub nieprawidłowe współrzędne pokazują stan niedostępnej mapy. Brak lub odrzucenie tokenu, brak natywnego SDK, błąd inicjalizacji i błąd wczytywania mają osobne komunikaty. Błąd wczytywania udostępnia ponowienie; zmiana tokenu wymaga restartu Metro i ponownego załadowania aplikacji. Szczegóły trasy i Places działają bez mapy. Atrybucja Mapbox pozostaje widoczna; ta funkcja nie wymaga dostępu do lokalizacji urządzenia.

Po zmianie natywnych pluginów: `npx expo prebuild --no-install --platform all`, a następnie `npm run ios` lub `npm run android`. Katalogi `ios/` i `android/` są generowane i ignorowane przez Git. Sam prebuild, eksport JavaScript ani testy jednostkowe nie potwierdzają działania Mapbox na urządzeniu — potrzebny jest uruchomiony development build.

Expo SDK 58 domyślnie generuje cykl życia UIScene wymagany przez Xcode 27 / iOS 27. Nie dodawaj starego `ios.enableSceneSupport` z SDK 57. Po zmianie SDK wykonaj `npx expo prebuild --clean --platform all` i pełny build iOS/Android — samo przeładowanie Metro nie aktualizuje kodu natywnego. Katalogi natywne są generowane; własne zmiany wprowadzaj przez konfigurację Expo lub pluginy. [Instrukcja aktualizacji Expo](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/).

Weryfikacja SDK 58: prebuild i kompilacja development builda iOS przeszły; aplikacja została zainstalowana, Metro zbudowało bundle iOS, a logi startu nie zawierają asercji UIScene. Renderowanie Mapbox pozostaje niezweryfikowane wizualnie z powodu braku uprawnień do sterowania symulatorem. Android nie został zbudowany ani uruchomiony lokalnie z powodu braku JDK i Android SDK. Nawigacja zakładek, szczegóły trasy, geometria mapy web, wybór znacznika, kadrowanie i szczegóły Place zostały sprawdzone w przeglądarce.

## Budowanie aplikacji

Do zbudowania plików instalacyjnych służy EAS Build — buduje w chmurze, więc **iOS można zbudować także z komputera z Windows**:

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile development
eas build --platform ios --profile development-simulator  # symulator iOS
eas build --platform android --profile preview   # plik .apk do instalacji
eas build --platform ios                         # wymaga konta Apple Developer
```

Ustaw także `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` w środowisku EAS używanym przez dany profil. Nie zapisuj wartości tokenu w `eas.json`. Profil `development` ma włączone API mock; `development-simulator` dziedziczy ten profil. Nie wykonuj builda do Expo Go — wymagany jest własny development client.


## Redesign Trasa (2026-12-07)

Aktualnym źródłem wyglądu jest `../docs/Poznań Route Planner.html`; specyfikacje z października są historyczne. Aplikacja używa Nunito 800 dla nagłówków i Manrope 400/500/600/700 dla interfejsu. Importy fontów wskazują konkretne pliki wag, żeby eksport nie zawierał całych rodzin. Kolory, typografia, odstępy i promienie pozostają w jednym `src/theme/tokens.ts`. Kolor tekstu pomocniczego jest lekko przyciemniony do `#74716B`, aby zachować kontrast AA na tle papieru.

Home otwiera generator wyłącznie od wyboru miasta. Etapy „How it works” są informacyjne. Kreator udostępnia Culture (`sightseeing`), Food i Entertainment oraz „Select all”; `nature` pozostaje poprawnym identyfikatorem w kontrakcie i istniejących danych, ale nie jest opcją kreatora ani filtra odkrywania. Odtwarzanie preferencji usuwa wycofane wybory z kreatora, a historia udanej generacji nadal umożliwia regenerację poprzedniej trasy.

Budżet ma rozłączne tryby przedziałów i wpisanej kwoty, z zachowaniem obu szkiców przy nawigacji. Tylko aktywna kwota trafia do `budgetPln`; metadane interfejsu nie są wysyłane. Presety zachowują kwoty 0/100/150/300 PLN. API obsługuje wyłącznie budżet na osobę. Ekran mówi to wprost i nie zawiera selektora zakresu budżetu; aplikacja nie dodaje liczby osób ani przeliczeń. Czas pozostaje wymagany zgodnie z kontraktem, pomimo opcjonalnego czasu w prototypie.

Szczegóły miejsca i punktu trasy współdzielą prezentację. Lista punktów jest ciągłą osią trasy, uporządkowaną według `position`. Mapbox i Leaflet nadal rysują wyłącznie geometrię API; położenie arkusza uwzględnia rzeczywistą wysokość treści, a atrybucja jest widoczna nad arkuszem.

Wyniki audytu, testów oraz ograniczenia: [frontend redesign verification](../docs/integration/frontend-redesign.md).


## My Routes i lokalne zapisywanie (2026-12-09)

Menu z trzema kropkami w nagłówku trasy udostępnia „Save route” oraz, dla wygenerowanej trasy z zachowanymi preferencjami, „Regenerate route”. Regeneracja wymaga potwierdzenia i zmienia wyłącznie bieżącą trasę. Zapisana kopia pozostaje bez zmian. „Start Route” pozostaje jedyną główną akcją w dolnym pasku.

„My Routes” zawiera pełne lokalne kopie odpowiedzi API: miasto, tytuł, kategorie, statystyki, uporządkowane Places, opisy, obrazy i geometrię. Zapis obejmuje też preferencje udanej generacji, jeżeli są dostępne, oraz rzeczywistą datę zapisu. Klucz AsyncStorage/localStorage to `trasa.saved-routes.v1`, niezależny od roboczych preferencji i bieżącej trasy. React Query aktualizuje listę po zapisie i usunięciu. Operacje są szeregowane w ramach uruchomionej aplikacji; ponowne zapisanie identycznej trasy nie tworzy duplikatu. Usunięcie jednej kopii wymaga potwierdzenia.

Zapisy nie są synchronizowane z kontem ani pomiędzy urządzeniami. Wyczyszczenie danych aplikacji/przeglądarki je usuwa. Błędy odczytu i zapisu są widoczne; uszkodzona kolekcja nie jest zastępowana pustą listą. Stary adres `/saved` przekierowuje do `/my-route` (My Routes), zamiast utrzymywać drugi, niepodłączony ekran zapisów.

Dlaczego lokalnie: aktualny OpenAPI nie zawiera operacji zapisu wygenerowanej trasy, a `POST /route-generator` jest efemeryczny. Historyczny Express `/saved-plans` używa innych identyfikatorów przystanków, modelu planera i sesji cookie oraz odtwarza dane zamiast przechowywać obecną geometrię API. Nie jest zgodnym magazynem tych snapshotów. Nie dodano endpointów ani modelu backendowego.

Ceglasty akcent pozostaje głównym kolorem akcji i mapy. Token `success: #278253` jest używany oszczędnie w instrukcji Home, zakończonych etapach, zaznaczeniach i potwierdzeniu zapisu.

Audyt zapisu i wyniki weryfikacji: [local saved routes](../docs/integration/local-saved-routes.md).
