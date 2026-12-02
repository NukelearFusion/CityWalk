# CityWalk — mobile app

Aplikacja mobilna z gotowymi trasami spacerowymi po miastach.
React Native (Expo), iOS + Android, jeden kod źródłowy.

## Wymagania

- Node.js 20+
- Telefon z aplikacją **Expo Go** ([Android](https://play.google.com/store/apps/details?id=host.exp.exponent) / [iOS](https://apps.apple.com/app/expo-go/id982107779)) — telefon i komputer muszą być w tej samej sieci Wi-Fi
- Opcjonalnie: Android Studio, jeśli chcesz uruchamiać na emulatorze

## Uruchomienie

```bash
npm install --legacy-peer-deps
npm start
```

Zeskanuj kod QR z terminala: aparatem (iOS) lub z poziomu Expo Go (Android).

Dodatkowe komendy:

```bash
npm run android     # otwiera od razu na podłączonym urządzeniu / emulatorze
npm run web         # podgląd w przeglądarce (bez mapy)
npm run typecheck   # kontrola typów
npm run lint
```

## Struktura projektu

```
src/
├── app/                  # ekrany — routing plikowy (expo-router)
│   ├── (tabs)/           # dolna nawigacja: start, miasta, szukaj
│   ├── city/[slug].tsx   # trasy w wybranym mieście
│   └── route/[routeId]/index.tsx  # szczegóły trasy: opis, statystyki, mapa, punkty
├── api/                  # warstwa danych: REST API lub dane testowe
├── components/           # komponenty współdzielone
│   └── ui/               # prymitywy: Text, Card, Chip, Button, Screen
├── theme/                # tokeny designu — kolory, odstępy, typografia
├── i18n/                 # tłumaczenia PL / EN
├── lib/                  # obliczenia geograficzne, formatowanie
└── types/                # model domenowy (kontrakt z API)
```

### Zasady, które trzymają projekt w ryzach

- **Żaden ekran nie zawiera na sztywno koloru ani wartości w pikselach.** Wszystko pochodzi z `src/theme/tokens.ts`, dzięki czemu odstępy i kontrasty są spójne, a tryb ciemny działa bez dodatkowej pracy.
- **Teksty nie są wpisywane w komponentach.** Katalog `src/i18n` wymusza komplet kluczy w każdym języku — brakujące tłumaczenie to błąd kompilacji, a nie pusta etykieta w aplikacji.
- **Ekrany nie wiedzą, skąd pochodzą dane.** Korzystają z hooków w `src/api/queries.ts`; podmiana danych testowych na prawdziwe API nie wymaga zmian w żadnym ekranie.

## Dane

Skopiuj `.env.example` do `.env`. `EXPO_PUBLIC_API_MOCK=true` jawnie włącza dane testowe Poznania dla sześciu publicznych operacji. Geometrie i statystyki są przykładowymi danymi, niezweryfikowanymi przez dostawcę tras. Generator wybiera spośród czterech kompletnych, stałych przykładów: Stare Miasto, Plac Wolności i Zamek, rogale i kawa oraz parki. Nie implementuje algorytmu planowania. `maxMinutes: 30` zwraca `422 NO_FEASIBLE_ROUTE`. Przykład kulinarny wymaga co najmniej 95 zł i 105 minut; parki wymagają intensywności medium lub high.

Aby podłączyć backend zgodny z `docs/api/openapi.yaml`, ustaw `EXPO_PUBLIC_API_MOCK=false` oraz absolutny `EXPO_PUBLIC_API_URL`, np. `http://192.168.0.10:4000/api/v1` (adres komputera w sieci LAN, nie `localhost`). Brak URL nie włącza mocków. Po zmianie `.env` uruchom `npx expo start -c`.

`npm run api:generate` odtwarza `src/api/generated.ts` z OpenAPI. Nie edytuj tego pliku ręcznie. `npm run test:api` sprawdza transport i mocki bez uruchamiania Expo. Generator deklaruje peer TypeScript 5, a aplikacja używa TypeScript 6; do instalacji użyj `npm install --legacy-peer-deps` lub `npm ci --legacy-peer-deps`.

`src/api/client.ts` zwraca typy transportowe. Przeglądanie tras korzysta bezpośrednio z wygenerowanych typów; `presentation.ts` zachowuje tylko adapter miast. Generator używa bezpośrednio `GenerateRouteRequest` i `GeneratedRoute`: 1–4 kategorie, całkowity budżet 0–100000 PLN na osobę, 30–720 minut i intensywność low/medium/high. „Wygeneruj ponownie” używa ostatnich udanych preferencji i opcjonalnie wyklucza obecne miejsca przez `excludePlaceIds`. Niepowodzenie zachowuje obecną trasę. Preferencje i ostatni wynik są przechowywane lokalnie pod nowymi kluczami v2; stare struktury planera nie są odczytywane. Szczegóły miejsca są niezależne od trasy: `/place/{placeId}` wywołuje `GET /places/{placeId}`. Lista punktów i mapa korzystają z miejsc osadzonych w trasie, bez osobnych zapytań dla każdego punktu. Filtry poza `cityId` działają lokalnie. Brakujące w kontrakcie liczniki miast i daty publikacji nie są wymyślane. Stare sesje cookie, zapisane trasy i ulubione są jawnie niepodłączone w fazie 1. `setAccessToken(token)` ustawia token Bearer wyłącznie w pamięci; pełne logowanie i odświeżanie sesji pozostają poza zakresem.

Podgląd w przeglądarce (`npm run web`) działa na porcie 8081, więc ten adres musi być dodany do `CORS_ORIGINS` w `server/apps/api/.env`.

## Mapa

Mapy działają przez `react-native-maps`: na iOS Apple Maps (bez klucza), na Androidzie Google Maps.

W Expo Go mapa działa od razu. Klucz Google Maps API będzie potrzebny dopiero przy budowaniu samodzielnej aplikacji na Androida — należy go wtedy dodać w `app.json` w sekcji `android.config.googleMaps.apiKey`.

## Budowanie aplikacji

Do zbudowania plików instalacyjnych służy EAS Build — buduje w chmurze, więc **iOS można zbudować także z komputera z Windows**:

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview   # plik .apk do instalacji
eas build --platform ios                         # wymaga konta Apple Developer
```
