import type { RouteCategory } from '@/types/domain';
import type { INTEREST_CATEGORY_IDS } from '@/lib/generator';
import type { CategoryId } from '@/types/api';

/**
 * Translation catalogue.
 *
 * English is the source language, as in the design mockups; `pl` must declare
 * exactly the same keys, which TypeScript enforces through the `Translations`
 * type below. A missing or misspelled key is a compile error, not a blank
 * label at runtime.
 */

interface InterestCopy {
  /** Card title in the wizard ("Sightseeing & Culture"). */
  title: string;
  /** Card subtitle ("Landmarks, architecture, museums"). */
  hint: string;
}

const en = {
  map: {
    loading: 'Loading map…',
    'missing-geometry': 'The route map is not available yet.',
    'invalid-coordinates': 'The route contains invalid map coordinates.',
    'missing-token': 'The map is not configured. Route and Place details are still available.',
    'invalid-token': 'Map access is unavailable. Route and Place details are still available.',
    'sdk-unavailable': 'This app build cannot display the map. Install an updated development build.',
    'load-error': 'The map could not load. Check your connection and try again.',
  },
  apiCategories: {
    sightseeing: 'Culture', food: 'Food', entertainment: 'Entertainment', nature: 'Nature',
  } satisfies Record<CategoryId, string>,
  place: {
    details: 'Place details', description: 'About this place', address: 'Address',
    visit: 'Estimated visit', cost: 'Estimated cost',
    unavailableTitle: 'Place unavailable',
    unavailableBody: 'This place does not exist or is no longer available.',
  },
  common: {
    appName: 'Trasa',
    retry: 'Try again',
    loading: 'Loading…',
    errorTitle: 'Something went wrong',
    errorBody: 'We could not load the data. Check your connection and try again.',
    notFoundTitle: 'Not found',
    notFoundBody: 'This page does not exist or has been removed.',
    back: 'Back',
    seeAll: 'See all',
    chooseCity: 'Choose a city',
    close: 'Close',
    cancel: 'Cancel',
  },
  tabs: {
    home: 'Home',
    explore: 'Explore',
    myRoutes: 'My Routes',

    saved: 'Saved',

    myRoute: 'My Route',
},
  footer: {
    tagline: 'Walking routes built around your time and budget.',
    mapCredit: 'Map data © OpenStreetMap contributors',
  },
  home: {
    title: 'Plan your perfect city walk.',
    subtitle:
      "Tell us what you want to see, eat or do, and we'll build a route that fits your time and budget.",
    howItWorks: 'How it works',
    stepCity: 'City',
    stepInterests: 'Interests',
    stepBudget: 'Budget',
    stepTime: 'Time',
    generate: 'Generate Route',
    popular: 'Popular routes',
    popularCaption: 'Ready-made examples',
    example: 'Example',
    emptyBody: 'No route has been published so far.',
  },
  interests: {
    sightseeing: {
      title: 'Culture',

      hint: 'Landmarks, architecture, museums',
    },
    food: { title: 'Food', hint: 'Local cuisine, cafés, bakeries' },
    entertainment: {
      title: 'Entertainment',

      hint: 'Interactive fun, leisure, nightlife',
    },
  } satisfies Record<(typeof INTEREST_CATEGORY_IDS)[number], InterestCopy>,
  explore: {
    title: 'Explore',
    subtitle: 'Browse cities and ready-made routes, or search for one.',
    citiesTitle: 'Cities',
    routesTitle: 'Routes',
  },
  cities: {
    routeCount: {
      one: '%{count} route',
      few: '%{count} routes',
      many: '%{count} routes',
    },
    emptyTitle: 'No cities',
    emptyBody: 'No city has been added yet.',
  },
  city: {
    routesTitle: 'Routes in this city',
    emptyTitle: 'No routes',
    emptyBody: 'There are no routes available in this city yet.',
  },
  search: {
    placeholder: 'Route name or city',
    clear: 'Clear',
    resultCount: {
      one: '%{count} result',
      few: '%{count} results',
      many: '%{count} results',
    },
    emptyTitle: 'No results',
    emptyBody: 'No route matches the selected criteria. Try relaxing the filters.',
    duration: 'Duration',
    distance: 'Distance',
    category: 'Category',
    anyDuration: 'Any',
    anyDistance: 'Any',
    anyCategory: 'All',
    upTo: 'up to %{value}',
  },
  route: {
    eyebrow: 'Route · %{city}',
    statDuration: 'duration',
    statWalking: 'walking',
    statWalkingTime: 'walking time',
    statVisitTime: 'visits',
    statStops: 'stops',
    statCost: 'est. cost',
    descriptionTitle: 'About this route',
    mapTitle: 'Route map',
    stopsTitle: 'Stops',
    startRoute: 'Start Route',
    actions: 'Route actions',
    startingPoint: 'Starting point',
    emptyStops: 'This route has no stops defined yet.',
    free: 'Free',
    stopCounter: 'Stop %{position} of %{total}',
    itinerary: 'Itinerary',
    recenter: 'Show the whole route',
    next: 'Next:',
    lastStop: 'This is the last stop',
    openInMaps: 'Open in Maps',
    nextStop: 'Next stop',
    finish: 'Finish',
    backToRoute: 'Back to route',
    details: 'Stop details',
  },
  plan: {
    stepOf: 'Step %{step} of 4 · %{stage}',
    cityTitle: 'Where are you walking?',
    citySubtitle: 'Routes are built from places in this city.',
    interestsTitle: 'What are you into?',
    interestsSubtitle: 'Choose any combination.',
    selected: '%{count} of %{total} selected',
    selectAll: 'Select all',
    continue: 'Continue',
    budgetTitle: 'Budget per person',
    budgetSubtitle: 'Estimated whole PLN per person for tickets, activities and food.',
    tiers: {
      FREEISH: { title: 'Free-ish', range: '0 – 30 zł' },
      BUDGET: { title: 'Budget', range: '31 – 100 zł' },
      MODERATE: { title: 'Moderate', range: '101 – 250 zł' },
      PREMIUM: { title: 'Premium', range: '251+ zł' },
    },
    customAmount: 'Budget per person (PLN)',
    budgetHint: 'Whole PLN from 0 to 100000. Zero means free places only.',
    chooseRange: 'Choose a range',
    enterAmount: 'Enter amount',
    yourBudget: 'Your budget',
    perPerson: 'Per person',
    timeTitle: 'Time and walking intensity',
    timeSubtitle: 'Set the maximum total time for walking and visits.',
    customDuration: 'Maximum duration (minutes)',
    durationHint: 'A whole number from 30 to 720 minutes, including visits.',
    intensityTitle: 'Walking intensity',
    intensityHint: 'Maximum walking distance, in addition to your budget and time limits.',
    intensities: { low: 'Low · up to 3 km', medium: 'Medium · up to 6 km', high: 'High · up to 10 km' },
    generate: 'Generate Route',
    generating: 'Building your route…',
    regenerate: 'Regenerate route',
    regenerateTitle: 'Regenerate route?',
    regenerateBody: 'A new route will be generated based on your preferences. Your current route will be replaced.',
    confirmRegenerate: 'Regenerate',
    excludeCurrent: 'Avoid places in this route',
    regenerationHint: 'Regeneration uses the preferences that produced this route.',
    keepCurrent: 'Your current route is still available.',
    notEnough: 'No route fits these preferences. Adjust categories, budget, time or intensity, or allow the current places when regenerating.',
    networkError: 'Unable to reach the API. Check your connection and try again.',
    providerError: 'The route provider is unavailable. Try again shortly.',
    unavailable: 'The route could not be built right now. Please try again.',
    invalidCity: 'Choose a supported city.',
    invalidCategories: 'Choose at least one interest category.',
    invalidBudget: 'Enter a whole PLN budget from 0 to 100000 per person.',
    invalidDuration: 'Enter a whole number of minutes from 30 to 720.',
    invalidIntensity: 'Choose low, medium or high walking intensity.',
    invalidPreferences: 'Check your preferences and try again.',
    eyebrow: 'Your route · %{city}',
    change: 'Change preferences',

    groupUnavailable: 'Whole-group budgets are unavailable. Set a budget for one person.',

    wholeGroup: 'Whole group',

    budgetAppliesTo: 'Budget applies to',
},
  myRoute: {
    emptyTitle: 'No route yet',
    emptyBody: 'Build a walk from your interests and budget — it will appear here.',
    cta: 'Create your route',
  },
  saved: {
    title: 'My Routes',
    emptyTitle: 'No saved routes yet',
    emptyBody: 'Generate a route, then choose Save route from its three-dot menu.',
    localNotice: 'Saved on this device only. Routes are not synced to an account.',
    save: 'Save route',
    saving: 'Saving…',
    savedDone: 'Saved',
    savedHere: 'Saved on this device.',
    savedOn: 'Saved %{date}',
    remove: 'Delete route',
    deleteTitle: 'Delete saved route?',
    deleteBody: '“%{title}” will be removed from this device.',
    deleting: 'Deleting…',
    readError: 'Could not load saved routes. Try again; existing data has not been replaced.',
    writeError: 'Could not save your changes. Check device storage and try again.',

    signInToSave: 'Sign in to save',

    unfavorite: 'Remove from favourites',

    favorite: 'Add to favourites',

    favoritesTitle: 'Favourite routes',

    plansTitle: 'Your routes',

    signedOutBody: 'Sign in to save planned routes and favourite ready-made ones.',

    signedOutTitle: 'Keep the routes you like',
},
  auth: {
    signInTitle: 'Welcome back',
    signInSubtitle: 'Sign in to keep the routes you like.',
    signUpTitle: 'Create your account',
    signUpSubtitle: 'Save routes and pick them up on any device.',
    name: 'Name',
    email: 'E-mail',
    password: 'Password',
    passwordHint: 'At least 8 characters',
    signIn: 'Sign in',
    signUp: 'Create account',
    toSignUp: 'New here? Create an account',
    toSignIn: 'Already have an account? Sign in',
    invalid: 'Wrong e-mail or password.',
    exists: 'An account with this e-mail already exists.',
    weakPassword: 'Use at least 8 characters for the password.',
    missing: 'Fill in every field.',
    adminOnly: 'Administrator accounts sign in through the admin panel.',
    failed: 'Could not reach the server. Try again.',

    signedInAs: 'Signed in as %{name}',

    signOut: 'Sign out',
},
  units: {
    minutesShort: '%{value} min',
    hoursShort: '%{value} h',
    hoursMinutesShort: '%{hours} h %{minutes} min',
    kilometersShort: '%{value} km',
    metersShort: '%{value} m',
    currency: '%{value} zł',
    approxCurrency: '~%{value} zł',
    stops: {
      one: '%{count} stop',
      few: '%{count} stops',
      many: '%{count} stops',
    },
  },

    categories: {
    HISTORICAL: 'Historical',
    NATURE: 'Nature',
    ARCHITECTURE: 'Architecture',
    CULTURE: 'Culture',
    FOOD: 'Food',
  } satisfies Record<RouteCategory, string>,
};

/**
 * Shape every locale must satisfy.
 *
 * Derived from the English catalogue without `as const`, so the fields are
 * typed as `string` rather than as their literal values — otherwise no other
 * language could ever satisfy it.
 */
export type Translations = typeof en;

const pl: Translations = {
  map: {
    loading: 'Ładowanie mapy…',
    'missing-geometry': 'Mapa tej trasy nie jest jeszcze dostępna.',
    'invalid-coordinates': 'Trasa zawiera nieprawidłowe współrzędne mapy.',
    'missing-token': 'Mapa nie jest skonfigurowana. Szczegóły trasy i miejsc są nadal dostępne.',
    'invalid-token': 'Dostęp do mapy jest niedostępny. Szczegóły trasy i miejsc są nadal dostępne.',
    'sdk-unavailable': 'Ta wersja aplikacji nie obsługuje mapy. Zainstaluj aktualny development build.',
    'load-error': 'Nie udało się wczytać mapy. Sprawdź połączenie i spróbuj ponownie.',
  },
  apiCategories: {
    sightseeing: 'Kultura', food: 'Jedzenie', entertainment: 'Rozrywka', nature: 'Przyroda',
  },
  place: {
    details: 'Szczegóły miejsca', description: 'O miejscu', address: 'Adres',
    visit: 'Szacowany czas zwiedzania', cost: 'Szacowany koszt',
    unavailableTitle: 'Miejsce niedostępne',
    unavailableBody: 'To miejsce nie istnieje lub nie jest już dostępne.',
  },
  common: {
    appName: 'Trasa',
    retry: 'Spróbuj ponownie',
    loading: 'Ładowanie…',
    errorTitle: 'Coś poszło nie tak',
    errorBody: 'Nie udało się pobrać danych. Sprawdź połączenie i spróbuj ponownie.',
    notFoundTitle: 'Nie znaleziono',
    notFoundBody: 'Ta strona nie istnieje lub została usunięta.',
    back: 'Wstecz',
    seeAll: 'Zobacz wszystkie',
    chooseCity: 'Wybierz miasto',
    close: 'Zamknij',
    cancel: 'Anuluj',
  },
  tabs: {
    home: 'Start',
    explore: 'Odkrywaj',
    myRoutes: 'Moje trasy',

    saved: 'Zapisane',

    myRoute: 'Moja trasa',
},
  footer: {
    tagline: 'Trasy spacerowe dopasowane do Twojego czasu i budżetu.',
    mapCredit: 'Dane mapy © współtwórcy OpenStreetMap',
  },
  home: {
    title: 'Zaplanuj idealny spacer po mieście.',
    subtitle:
      'Powiedz, co chcesz zobaczyć, zjeść lub zrobić, a ułożymy trasę dopasowaną do Twojego czasu i budżetu.',
    howItWorks: 'Jak to działa',
    stepCity: 'Miasto',
    stepInterests: 'Zainteresowania',
    stepBudget: 'Budżet',
    stepTime: 'Czas',
    generate: 'Utwórz trasę',
    popular: 'Popularne trasy',
    popularCaption: 'Gotowe przykłady',
    example: 'Przykład',
    emptyBody: 'Nie opublikowano jeszcze żadnej trasy.',
  },
  interests: {
    sightseeing: {
      title: 'Kultura',

      hint: 'Zabytki, architektura, muzea',
    },
    food: {
      title: 'Jedzenie',

      hint: 'Kuchnia lokalna, kawiarnie, piekarnie',
    },
    entertainment: {
      title: 'Rozrywka',

      hint: 'Atrakcje, wypoczynek, życie nocne',
    },
  },
  explore: {
    title: 'Odkrywaj',
    subtitle: 'Przeglądaj miasta i gotowe trasy albo wyszukaj trasę.',
    citiesTitle: 'Miasta',
    routesTitle: 'Trasy',
  },
  cities: {
    routeCount: {
      one: '%{count} trasa',
      few: '%{count} trasy',
      many: '%{count} tras',
    },
    emptyTitle: 'Brak miast',
    emptyBody: 'Żadne miasto nie zostało jeszcze dodane.',
  },
  city: {
    routesTitle: 'Trasy w mieście',
    emptyTitle: 'Brak tras',
    emptyBody: 'W tym mieście nie ma jeszcze dostępnych tras.',
  },
  search: {
    placeholder: 'Nazwa trasy lub miasto',
    clear: 'Wyczyść',
    resultCount: {
      one: '%{count} wynik',
      few: '%{count} wyniki',
      many: '%{count} wyników',
    },
    emptyTitle: 'Brak wyników',
    emptyBody: 'Żadna trasa nie pasuje do wybranych kryteriów. Spróbuj poluzować filtry.',
    duration: 'Czas trwania',
    distance: 'Dystans',
    category: 'Kategoria',
    anyDuration: 'Dowolny',
    anyDistance: 'Dowolny',
    anyCategory: 'Wszystkie',
    upTo: 'do %{value}',
  },
  route: {
    eyebrow: 'Trasa · %{city}',
    statDuration: 'czas',
    statWalking: 'pieszo',
    statWalkingTime: 'czas spaceru',
    statVisitTime: 'zwiedzanie',
    statStops: 'punkty',
    statCost: 'koszt',
    descriptionTitle: 'O trasie',
    mapTitle: 'Mapa trasy',
    stopsTitle: 'Punkty',
    startRoute: 'Rozpocznij trasę',
    actions: 'Opcje trasy',
    startingPoint: 'Punkt startowy',
    emptyStops: 'Ta trasa nie ma jeszcze zdefiniowanych punktów.',
    free: 'Bezpłatnie',
    stopCounter: 'Punkt %{position} z %{total}',
    itinerary: 'Plan trasy',
    recenter: 'Pokaż całą trasę',
    next: 'Dalej:',
    lastStop: 'To ostatni punkt',
    openInMaps: 'Otwórz w Mapach',
    nextStop: 'Następny punkt',
    finish: 'Zakończ',
    backToRoute: 'Wróć do trasy',
    details: 'Szczegóły punktu',
  },
  plan: {
    stepOf: 'Krok %{step} z 4 · %{stage}',
    cityTitle: 'Gdzie chcesz spacerować?',
    citySubtitle: 'Trasa powstanie z miejsc w tym mieście.',
    interestsTitle: 'Na co masz dziś ochotę?',
    interestsSubtitle: 'Wybierz co najmniej jedną kategorię. Możesz je łączyć.',
    selected: 'Wybrano %{count} z %{total}',
    selectAll: 'Wybierz wszystkie',
    continue: 'Dalej',
    budgetTitle: 'Jaki masz budżet na osobę?',
    budgetSubtitle: 'Szacowany budżet w pełnych złotych na osobę na bilety, atrakcje i jedzenie.',
    tiers: {
      FREEISH: { title: 'Prawie za darmo', range: '0 – 30 zł' },
      BUDGET: { title: 'Oszczędnie', range: '31 – 100 zł' },
      MODERATE: { title: 'Umiarkowanie', range: '101 – 250 zł' },
      PREMIUM: { title: 'Premium', range: '251+ zł' },
    },
    customAmount: 'Budżet na osobę (PLN)',
    budgetHint: 'Pełne złote od 0 do 100000. Zero oznacza wyłącznie bezpłatne miejsca.',
    chooseRange: 'Wybierz przedział',
    enterAmount: 'Wpisz kwotę',
    yourBudget: 'Twój budżet',
    perPerson: 'Na osobę',
    timeTitle: 'Czas i intensywność spaceru',
    timeSubtitle: 'Ustaw maksymalny łączny czas spaceru i zwiedzania.',
    customDuration: 'Maksymalny czas (minuty)',
    durationHint: 'Liczba całkowita od 30 do 720 minut, łącznie ze zwiedzaniem.',
    intensityTitle: 'Intensywność spaceru',
    intensityHint: 'Maksymalny dystans pieszy, oprócz limitu budżetu i czasu.',
    intensities: { low: 'Niska · do 3 km', medium: 'Średnia · do 6 km', high: 'Wysoka · do 10 km' },
    generate: 'Utwórz trasę',
    generating: 'Układamy trasę…',
    regenerate: 'Wygeneruj ponownie',
    regenerateTitle: 'Wygenerować trasę ponownie?',
    regenerateBody: 'Nowa trasa zostanie wygenerowana według Twoich preferencji i zastąpi obecną trasę.',
    confirmRegenerate: 'Wygeneruj ponownie',
    excludeCurrent: 'Pomiń miejsca z tej trasy',
    regenerationHint: 'Ponowne generowanie używa preferencji, dla których powstała ta trasa.',
    keepCurrent: 'Twoja obecna trasa jest nadal dostępna.',
    notEnough: 'Brak trasy dla tych preferencji. Zmień kategorie, budżet, czas lub intensywność albo dopuść obecne miejsca przy ponownym generowaniu.',
    networkError: 'Brak połączenia z API. Sprawdź połączenie i spróbuj ponownie.',
    providerError: 'Dostawca tras jest niedostępny. Spróbuj ponownie za chwilę.',
    unavailable: 'Nie udało się teraz ułożyć trasy. Spróbuj ponownie.',
    invalidCity: 'Wybierz obsługiwane miasto.',
    invalidCategories: 'Wybierz co najmniej jedną kategorię zainteresowań.',
    invalidBudget: 'Podaj budżet na osobę w pełnych złotych od 0 do 100000.',
    invalidDuration: 'Podaj całkowitą liczbę minut od 30 do 720.',
    invalidIntensity: 'Wybierz niską, średnią lub wysoką intensywność.',
    invalidPreferences: 'Sprawdź preferencje i spróbuj ponownie.',
    eyebrow: 'Twoja trasa · %{city}',
    change: 'Zmień preferencje',

    groupUnavailable: 'Budżet grupowy jest niedostępny. Ustaw kwotę dla jednej osoby.',

    wholeGroup: 'Cała grupa',

    budgetAppliesTo: 'Budżet dotyczy',
},
  myRoute: {
    emptyTitle: 'Brak trasy',
    emptyBody: 'Ułóż spacer według zainteresowań i budżetu — pojawi się tutaj.',
    cta: 'Utwórz trasę',
  },
  saved: {
    title: 'Moje trasy',
    emptyTitle: 'Brak zapisanych tras',
    emptyBody: 'Utwórz trasę, a potem wybierz Zapisz trasę w menu z trzema kropkami.',
    localNotice: 'Trasy są zapisane tylko na tym urządzeniu i nie są synchronizowane z kontem.',
    save: 'Zapisz trasę',
    saving: 'Zapisywanie…',
    savedDone: 'Zapisano',
    savedHere: 'Zapisano na tym urządzeniu.',
    savedOn: 'Zapisano %{date}',
    remove: 'Usuń trasę',
    deleteTitle: 'Usunąć zapisaną trasę?',
    deleteBody: 'Trasa „%{title}” zostanie usunięta z tego urządzenia.',
    deleting: 'Usuwanie…',
    readError: 'Nie udało się odczytać zapisanych tras. Spróbuj ponownie; dane nie zostały zastąpione.',
    writeError: 'Nie udało się zapisać zmian. Sprawdź pamięć urządzenia i spróbuj ponownie.',

    signInToSave: 'Zaloguj się, aby zapisać',

    unfavorite: 'Usuń z ulubionych',

    favorite: 'Dodaj do ulubionych',

    favoritesTitle: 'Ulubione trasy',

    plansTitle: 'Twoje trasy',

    signedOutBody: 'Zaloguj się, aby zapisywać ułożone trasy i ulubione gotowe trasy.',

    signedOutTitle: 'Zachowaj ulubione trasy',
},
  auth: {
    signInTitle: 'Witaj ponownie',
    signInSubtitle: 'Zaloguj się, aby zachować ulubione trasy.',
    signUpTitle: 'Załóż konto',
    signUpSubtitle: 'Zapisuj trasy i wracaj do nich na każdym urządzeniu.',
    name: 'Imię',
    email: 'E-mail',
    password: 'Hasło',
    passwordHint: 'Co najmniej 8 znaków',
    signIn: 'Zaloguj się',
    signUp: 'Załóż konto',
    toSignUp: 'Pierwszy raz? Załóż konto',
    toSignIn: 'Masz już konto? Zaloguj się',
    invalid: 'Nieprawidłowy e-mail lub hasło.',
    exists: 'Konto z tym adresem e-mail już istnieje.',
    weakPassword: 'Hasło musi mieć co najmniej 8 znaków.',
    missing: 'Wypełnij wszystkie pola.',
    adminOnly: 'Konta administratorów logują się w panelu administracyjnym.',
    failed: 'Brak połączenia z serwerem. Spróbuj ponownie.',

    signedInAs: 'Zalogowano jako %{name}',

    signOut: 'Wyloguj się',
},
  units: {
    minutesShort: '%{value} min',
    hoursShort: '%{value} h',
    hoursMinutesShort: '%{hours} h %{minutes} min',
    kilometersShort: '%{value} km',
    metersShort: '%{value} m',
    currency: '%{value} zł',
    approxCurrency: '~%{value} zł',
    stops: {
      one: '%{count} punkt',
      few: '%{count} punkty',
      many: '%{count} punktów',
    },
  },

    categories: {
    HISTORICAL: 'Historyczna',
    NATURE: 'Przyroda',
    ARCHITECTURE: 'Architektura',
    CULTURE: 'Kultura',
    FOOD: 'Kulinarna',
  },
};

export const catalogues = { en, pl } as const;

export type Locale = keyof typeof catalogues;

export const LOCALES = Object.keys(catalogues) as Locale[];

/** The interface is designed in English; Polish is available but not forced by the device. */
export const DEFAULT_LOCALE: Locale = 'en';
