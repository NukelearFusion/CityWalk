import type { components } from './generated';
import type { GenerateRouteRequest, ErrorResponse } from '../types/api';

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
      const place = route.stops.find((stop) => stop.place.id === decodeURIComponent(path.slice(8)))?.place;
      if (place) return json({ data: place } satisfies components['schemas']['PlaceResponse']);
    }
  }
  if (method === 'post' && path === '/route-generator') {
    const input = body as GenerateRouteRequest;
    if (input.cityId !== route.city.id) return failure(422, 'CITY_NOT_SUPPORTED', 'City is not supported.');
    if (
      input.maxMinutes < route.statistics.totalDurationMinutes ||
      input.budgetPln < route.statistics.estimatedCostPln ||
      route.statistics.distanceMeters > { low: 3000, medium: 6000, high: 10000 }[input.walkingIntensity] ||
      route.stops.some(({ place }) =>
        !place.categoryIds.some((id) => input.categoryIds.includes(id)) ||
        input.excludePlaceIds?.includes(place.id))
    ) return failure(422, 'NO_FEASIBLE_ROUTE', 'No route matches these preferences.');
    return json(generatedRouteFixture);
  }
  return failure(404, 'NOT_FOUND', 'Resource not found.');
}
