import type { TileTone } from '@/theme';
import type { CategoryId } from '@/types/api';

const CATEGORY_TONE: Record<CategoryId, TileTone> = {
  sightseeing: 'sage', food: 'blush', entertainment: 'sand', nature: 'mint',
};

export function categoryTone(categoryId: CategoryId): TileTone {
  return CATEGORY_TONE[categoryId];
}

/** Stable tone for a city, so the same city always gets the same tile. */
export function cityTone(slug: string): TileTone {
  const tones: TileTone[] = ['sage', 'blush', 'sand', 'stone', 'mint'];
  let hash = 0;
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return tones[hash % tones.length] ?? 'sage';
}
