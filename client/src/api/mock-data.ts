import type { components } from './generated';
import type { GenerateRouteRequest, GeneratedRoute, ErrorResponse } from '../types/api';
import { validateGenerationRequest, WALKING_LIMITS } from '../lib/generator';

export const citiesFixture = {
  data: [{
    id: 'city_poznan', name: 'Poznań',
    description: 'Spacery po historycznym centrum Poznania.',
    centerLatitude: 52.4083, centerLongitude: 16.9342,
  }],
} satisfies components['schemas']['CitiesResponse'];

export const categoriesFixture = {
  data: [
    { id: 'sightseeing', name: 'Zwiedzanie' },
    { id: 'food', name: 'Jedzenie' },
    { id: 'entertainment', name: 'Rozrywka' },
    { id: 'nature', name: 'Przyroda' },
  ],
} satisfies components['schemas']['CategoriesResponse'];

// Illustrative contract example, not a provider-verified pedestrian path.
export const routeFixture = {
  data: {
    id: 'route_stare_miasto', city: { id: 'city_poznan', name: 'Poznań' },
    title: 'Serce Starego Miasta', shortDescription: 'Krótki spacer od Rynku do Fary.',
    imageUrl: null, categoryIds: ['sightseeing', 'entertainment'],
    description: 'Spacer po historycznym centrum z czasem na zwiedzanie.',
    statistics: {
      distanceMeters: 250, walkingDurationMinutes: 4, visitDurationMinutes: 60,
      totalDurationMinutes: 64, estimatedCostPln: 0, stopCount: 2,
    },
    stops: [
      {
        position: 1,
        place: {
          id: 'place_stary_rynek', cityId: 'city_poznan', name: 'Stary Rynek',
          description: 'Historyczny rynek z renesansowym ratuszem.',
          address: 'Stary Rynek, Poznań', latitude: 52.4083, longitude: 16.9342,
          categoryIds: ['sightseeing', 'entertainment'], visitDurationMinutes: 30, estimatedCostPln: 0, imageUrl: null,
        },
      },
      {
        position: 2,
        place: {
          id: 'place_fara', cityId: 'city_poznan', name: 'Fara Poznańska',
          description: 'Barokowa bazylika przy ulicy Gołębiej.',
          address: 'ul. Gołębia 1, Poznań', latitude: 52.4065, longitude: 16.9345,
          categoryIds: ['sightseeing'], visitDurationMinutes: 30, estimatedCostPln: 0, imageUrl: null,
        },
      },
    ],
    geometry: {
      type: 'LineString',
      coordinates: [
        [16.9342, 52.4083], [16.9348, 52.4083], [16.9348, 52.4075],
        [16.9348, 52.4068], [16.9345, 52.4065],
      ],
    },
  },
} satisfies components['schemas']['CuratedRouteResponse'];

const route = routeFixture.data;
export const routesFixture = {
  data: [{
    id: route.id, city: route.city, title: route.title, shortDescription: route.shortDescription,
    imageUrl: route.imageUrl, categoryIds: route.categoryIds, statistics: route.statistics,
  }],
} satisfies components['schemas']['RoutesResponse'];

export const generatedRouteFixture = {
  data: {
    city: route.city, title: route.title, categoryIds: route.categoryIds,
    statistics: route.statistics, stops: route.stops, geometry: route.geometry,
  },
} satisfies components['schemas']['GeneratedRouteResponse'];

// Fixed complete alternatives, not a route-generation algorithm. All paths and
// estimates are illustrative development fixtures, not provider-verified data.
export const generatedRouteFixtures: GeneratedRoute[] = [
  generatedRouteFixture.data,
  {
    city: route.city, title: 'Od Placu Wolności do Zamku', categoryIds: ['sightseeing', 'entertainment'],
    statistics: {
      distanceMeters: 1100, walkingDurationMinutes: 16, visitDurationMinutes: 60,
      totalDurationMinutes: 76, estimatedCostPln: 0, stopCount: 2,
    },
    stops: [
      { position: 1, place: {
        id: 'place_plac_wolnosci', cityId: 'city_poznan', name: 'Plac Wolności',
        description: 'Śródmiejski plac z fontanną i przestrzenią wydarzeń kulturalnych.',
        address: 'Plac Wolności, Poznań', latitude: 52.4085, longitude: 16.9294,
        categoryIds: ['sightseeing', 'entertainment'], visitDurationMinutes: 30, estimatedCostPln: 0, imageUrl: null,
      } },
      { position: 2, place: {
        id: 'place_zamek', cityId: 'city_poznan', name: 'Zamek Cesarski',
        description: 'Dawna rezydencja cesarska, dziś centrum kultury. Spacer po otoczeniu zamku.',
        address: 'ul. Święty Marcin 80/82, Poznań', latitude: 52.4070, longitude: 16.9187,
        categoryIds: ['sightseeing', 'entertainment'], visitDurationMinutes: 30, estimatedCostPln: 0, imageUrl: null,
      } },
    ],
    geometry: { type: 'LineString', coordinates: [
      [16.9294, 52.4085], [16.9281, 52.4085], [16.9281, 52.4077],
      [16.9247, 52.4077], [16.9247, 52.4065], [16.9190, 52.4065], [16.9187, 52.4070],
    ] },
  },
  {
    city: route.city, title: 'Rogale i kawa na Starym Mieście', categoryIds: ['sightseeing', 'food', 'entertainment'],
    statistics: {
      distanceMeters: 350, walkingDurationMinutes: 5, visitDurationMinutes: 100,
      totalDurationMinutes: 105, estimatedCostPln: 95, stopCount: 2,
    },
    stops: [
      { position: 1, place: {
        id: 'place_rogalowe', cityId: 'city_poznan', name: 'Rogalowe Muzeum Poznania',
        description: 'Pokaz tradycji wypieku rogali świętomarcińskich. Koszt i czas są przykładowymi szacunkami.',
        address: 'ul. Klasztorna 23, Poznań', latitude: 52.4087, longitude: 16.9355,
        categoryIds: ['sightseeing', 'food', 'entertainment'], visitDurationMinutes: 60, estimatedCostPln: 60, imageUrl: null,
      } },
      { position: 2, place: {
        id: 'place_weranda', cityId: 'city_poznan', name: 'Weranda Caffe',
        description: 'Przerwa na kawę i coś słodkiego w pobliżu Fary. Koszt jest przykładowym szacunkiem.',
        address: 'ul. Świętosławska 10, Poznań', latitude: 52.4067, longitude: 16.9343,
        categoryIds: ['food'], visitDurationMinutes: 40, estimatedCostPln: 35, imageUrl: null,
      } },
    ],
    geometry: { type: 'LineString', coordinates: [
      [16.9355, 52.4087], [16.9355, 52.4083], [16.9343, 52.4083],
      [16.9343, 52.4075], [16.9343, 52.4067],
    ] },
  },
  {
    city: route.city, title: 'Zieleń Sołacza i Cytadeli', categoryIds: ['nature'],
    statistics: {
      distanceMeters: 3900, walkingDurationMinutes: 56, visitDurationMinutes: 60,
      totalDurationMinutes: 116, estimatedCostPln: 0, stopCount: 2,
    },
    stops: [
      { position: 1, place: {
        id: 'place_solacki', cityId: 'city_poznan', name: 'Park Sołacki',
        description: 'Park ze stawami i alejkami wśród zieleni Sołacza.',
        address: 'Park Sołacki, Poznań', latitude: 52.4231, longitude: 16.8988,
        categoryIds: ['nature'], visitDurationMinutes: 30, estimatedCostPln: 0, imageUrl: null,
      } },
      { position: 2, place: {
        id: 'place_cytadela', cityId: 'city_poznan', name: 'Park Cytadela',
        description: 'Rozległy park z alejkami spacerowymi na terenie dawnego fortu.',
        address: 'Park Cytadela, Poznań', latitude: 52.4215, longitude: 16.9354,
        categoryIds: ['nature'], visitDurationMinutes: 30, estimatedCostPln: 0, imageUrl: null,
      } },
    ],
    geometry: { type: 'LineString', coordinates: [
      [16.8988, 52.4231], [16.9010, 52.4217], [16.9115, 52.4217],
      [16.9233, 52.4193], [16.9237, 52.4250], [16.9287, 52.4267],
      [16.9320, 52.4255], [16.9354, 52.4215],
    ] },
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function failure(status: number, code: ErrorResponse['error']['code'], message: string): Response {
  return json({ error: { code, message } } satisfies ErrorResponse, status);
}

/** Small, explicit in-memory implementation of the six public operations. */
export async function mockRequest(method: string, resource: string, body?: unknown): Promise<Response> {
  const [path, search] = resource.split('?');
  const query = new URLSearchParams(search);
  if ([...query.keys()].some((key) => path !== '/routes' || key !== 'cityId')) {
    return failure(400, 'VALIDATION_ERROR', 'Unknown query parameter.');
  }
  if (method === 'get') {
    if (path === '/cities') return json(citiesFixture);
    if (path === '/categories') return json(categoriesFixture);
    if (path === '/routes') {
      const cityId = query.get('cityId');
      return json({ data: routesFixture.data.filter((item) => !cityId || item.city.id === cityId) });
    }
    if (path === `/routes/${route.id}`) return json(routeFixture);
    if (path.startsWith('/places/')) {
      const place = generatedRouteFixtures.flatMap((item) => item.stops)
        .find((stop) => stop.place.id === decodeURIComponent(path.slice(8)))?.place;
      if (place) return json({ data: place } satisfies components['schemas']['PlaceResponse']);
    }
  }
  if (method === 'post' && path === '/route-generator') {
    const issues = validateGenerationRequest(body);
    if (issues.length) return json({ error: {
      code: 'VALIDATION_ERROR', message: 'Invalid generation preferences.', issues,
    } } satisfies ErrorResponse, 400);
    const input = body as GenerateRouteRequest;
    if (input.cityId !== route.city.id) return failure(422, 'CITY_NOT_SUPPORTED', 'City is not supported.');
    const match = generatedRouteFixtures.find((fixture) =>
      fixture.statistics.totalDurationMinutes <= input.maxMinutes &&
      fixture.statistics.estimatedCostPln <= input.budgetPln &&
      fixture.statistics.distanceMeters <= WALKING_LIMITS[input.walkingIntensity] &&
      fixture.stops.every(({ place }) =>
        place.categoryIds.some((id) => input.categoryIds.includes(id)) &&
        !input.excludePlaceIds?.includes(place.id)));
    return match ? json({ data: match }) : failure(422, 'NO_FEASIBLE_ROUTE', 'No route matches these preferences.');
  }
  return failure(404, 'NOT_FOUND', 'Resource not found.');
}
