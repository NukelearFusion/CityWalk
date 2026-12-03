// Temporary adapters for existing screens. Transport types live in types/api.ts.
import type { City } from '../types/api';
import type { City as DisplayCity } from '../types/domain';

// Preserve the existing Poznań URL; other opaque IDs pass through unchanged.
export const cityKey = (id: string) => id === 'city_poznan' ? 'poznan' : id;
export const cityId = (key: string) => key === 'poznan' ? 'city_poznan' : key;

export function displayCity(city: City): DisplayCity {
  return {
    ...city, slug: cityKey(city.id), country: 'Polska', coverImageUrl: null, defaultZoom: 14,
  };
}
