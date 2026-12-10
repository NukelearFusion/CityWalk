import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Place } from '../planner/plan.ts';
import {
  MalformedAnswerError,
  buildCatalog,
  buildSystemPrompt,
  buildRouteMessage,
  buildWalk,
  cleanReply,
  cleanSuggestions,
  parseAnswer,
  toModelTurns,
  type ModelAnswer,
} from './assistant.ts';
import { toGeneratedRoute } from './generated-route.ts';

/** Old Town of Poznań, roughly. */
const CENTER = { latitude: 52.4084, longitude: 16.9342 };

let counter = 0;
function place(overrides: Partial<Place> & Pick<Place, 'name' | 'category'>): Place {
  counter += 1;
  return {
    id: `p${counter}`,
    description: '',
    latitude: CENTER.latitude + counter * 0.001,
    longitude: CENTER.longitude + counter * 0.001,
    costPln: 0,
    visitMinutes: 30,
    address: '',
    ...overrides,
  };
}

// Alphabetical, so references are predictable: Fara P1, Malta P2, Ratusz P3,
// Rogalowe Muzeum P4, Zamek P5.
const places = [
  place({ name: 'Ratusz', category: 'SIGHTSEEING', costPln: 25 }),
  place({ name: 'Fara', category: 'SIGHTSEEING' }),
  place({ name: 'Zamek', category: 'SIGHTSEEING', costPln: 25 }),
  place({ name: 'Rogalowe Muzeum', category: 'FOOD', costPln: 40 }),
  place({ name: 'Malta', category: 'NATURE' }),
];
const catalog = buildCatalog(places);

const answer = (overrides: Partial<ModelAnswer>): ModelAnswer => ({
  reply: 'Proszę bardzo.',
  stops: [],
  suggestions: [],
  ...overrides,
});

describe('buildCatalog', () => {
  it('lists each place once, alphabetically, with short references', () => {
    const withDuplicate = buildCatalog([...places, place({ name: ' ratusz ', category: 'FOOD' })]);

    assert.deepEqual(
      withDuplicate.map((entry) => `${entry.ref} ${entry.place.name}`),
      ['P1 Fara', 'P2 Malta', 'P3 Ratusz', 'P4 Rogalowe Muzeum', 'P5 Zamek'],
    );
  });
});

describe('buildSystemPrompt', () => {
  it('names the city and language and lists the catalogue', () => {
    const prompt = buildSystemPrompt({ cityName: 'Poznań', locale: 'en', catalog });

    assert.match(prompt, /for Poznań/);
    assert.match(prompt, /Answer in English/);
    assert.match(prompt, /^P4 \| Rogalowe Muzeum \| FOOD \| 40 PLN \| 30 min/m);
  });
});

describe('toModelTurns', () => {
  it("renames the assistant's turns to Gemini's `model` role", () => {
    assert.deepEqual(
      toModelTurns([
        { role: 'user', text: 'Cześć' },
        { role: 'assistant', text: 'Dzień dobry' },
      ]).map((turn) => turn.role),
      ['user', 'model'],
    );
  });
});

describe('parseAnswer', () => {
  it('accepts the expected shape and fills optional lists', () => {
    assert.deepEqual(parseAnswer('{"reply":"Hej"}'), { reply: 'Hej', stops: [], suggestions: [] });
  });

  it('rejects text that is not JSON or misses the reply', () => {
    assert.throws(() => parseAnswer('Sure! Here is a walk'), MalformedAnswerError);
    assert.throws(() => parseAnswer('{"stops":["P1"]}'), MalformedAnswerError);
  });
});

describe('cleanReply and cleanSuggestions', () => {
  it('replaces leaked references with place names', () => {
    assert.equal(cleanReply('Zacznij od P3, potem P99.', catalog), 'Zacznij od Ratusz, potem P99.');
  });

  it('trims, deduplicates and caps suggestions', () => {
    assert.deepEqual(
      cleanSuggestions([' Taniej ', 'Taniej', '', 'Krócej', 'Z dziećmi', 'Więcej']),
      ['Taniej', 'Krócej', 'Z dziećmi'],
    );
  });
});

describe('buildWalk', () => {
  it('returns no walk when the model proposed none', () => {
    assert.equal(buildWalk(answer({}), catalog, CENTER), null);
  });

  it('ignores unknown and repeated references', () => {
    const walk = buildWalk(answer({ stops: ['P1', 'P42', 'p1', 'P2'] }), catalog, CENTER);

    assert.ok(walk);
    assert.deepEqual(walk.places.map((stop) => stop.name).sort(), ['Fara', 'Malta']);
    assert.equal(walk.plan.stats.stopCount, 2);
  });

  it('drops places from the end of the model order until the budget holds', () => {
    const walk = buildWalk(
      answer({ stops: ['P1', 'P3', 'P4', 'P5'], budgetPln: 30 }),
      catalog,
      CENTER,
    );

    assert.ok(walk);
    assert.deepEqual(walk.places.map((stop) => stop.name).sort(), ['Fara', 'Ratusz']);
    assert.equal(walk.budgetPln, 30);
    assert.ok(walk.plan.stats.costPln <= 30);
  });

  it('respects a time limit', () => {
    const walk = buildWalk(
      answer({ stops: ['P1', 'P2', 'P3', 'P5'], maxMinutes: 70 }),
      catalog,
      CENTER,
    );

    assert.ok(walk);
    assert.ok(walk.plan.stats.durationMinutes <= 70);
    assert.equal(walk.maxMinutes, 70);
  });

  it('gives up when too few places survive the limits', () => {
    assert.equal(buildWalk(answer({ stops: ['P3', 'P4'], budgetPln: 10 }), catalog, CENTER), null);
  });

  it('reports the kinds of place and defaults budget and group size', () => {
    const walk = buildWalk(answer({ stops: ['P4', 'P2', 'P1'] }), catalog, CENTER);

    assert.ok(walk);
    assert.deepEqual(walk.interests, ['SIGHTSEEING', 'FOOD', 'NATURE']);
    assert.equal(walk.budgetPln, 40);
    assert.equal(walk.people, 1);
    assert.equal(walk.maxMinutes, null);
  });
});

describe('buildWalk with limits set by the traveller', () => {
  it('lets the request override what the model claims', () => {
    const walk = buildWalk(
      answer({ stops: ['P1', 'P3', 'P4', 'P5'], budgetPln: 500, people: 4 }),
      catalog,
      CENTER,
      { budgetPln: 30, people: 2 },
    );

    assert.ok(walk);
    assert.equal(walk.budgetPln, 30);
    assert.equal(walk.people, 2);
    assert.ok(walk.plan.stats.costPln <= 30);
  });

  it('starts the walk next to the given starting point', () => {
    const malta = places.find((entry) => entry.name === 'Malta')!;
    const walk = buildWalk(answer({ stops: ['P1', 'P2', 'P3'] }), catalog, malta);

    assert.ok(walk);
    assert.equal(walk.places[0]!.name, 'Malta');
  });
});

describe('buildRouteMessage', () => {
  it('adds what the planner already knows to the message', () => {
    const text = buildRouteMessage('Coś spokojnego nad wodą', {
      categoryIds: ['nature', 'food'],
      budgetPln: 60,
      maxMinutes: 120,
      walkingIntensity: 'low',
    });

    assert.match(text, /^Coś spokojnego nad wodą/);
    assert.match(text, /nature, food/);
    assert.match(text, /60 PLN/);
    assert.match(text, /120 min/);
    assert.match(text, /3 km/);
  });

  it('leaves the message alone when nothing else is known', () => {
    assert.equal(buildRouteMessage('Zabytki', undefined), 'Zabytki');
    assert.equal(buildRouteMessage('Zabytki', {}), 'Zabytki');
  });
});

describe('buildWalk with a walking limit', () => {
  it('skips a place that would make the walk too long on foot', () => {
    const far = place({ name: 'Daleko', category: 'NATURE', latitude: CENTER.latitude + 0.2 });
    const withFar = buildCatalog([...places, far]);
    const ref = (name: string) => withFar.find((entry) => entry.place.name === name)!.ref;

    const walk = buildWalk(
      answer({ stops: [ref('Fara'), ref('Daleko'), ref('Malta')] }),
      withFar,
      CENTER,
      {
        maxDistanceMeters: 3000,
      },
    );

    assert.ok(walk);
    assert.ok(!walk.places.some((stop) => stop.name === 'Daleko'));
    assert.ok(walk.plan.stats.distanceMeters <= 3000);
  });
});

describe('toGeneratedRoute', () => {
  const city = { id: 'city_poznan', name: 'Poznań' };

  it('has the shape the client renders for every generated route', () => {
    const walk = buildWalk(answer({ stops: ['P4', 'P1'] }), catalog, CENTER)!;
    const route = toGeneratedRoute(city, walk, 'Kawa i kościół');

    assert.deepEqual(route.city, city);
    assert.equal(route.title, 'Kawa i kościół');
    assert.deepEqual(route.categoryIds, ['sightseeing', 'food']);
    assert.equal(route.statistics.stopCount, 2);
    assert.equal(route.statistics.estimatedCostPln, 40);
    assert.equal(
      route.statistics.totalDurationMinutes,
      route.statistics.walkingDurationMinutes + route.statistics.visitDurationMinutes,
    );
    assert.deepEqual(
      route.stops.map((stop) => stop.position),
      [1, 2],
    );
    assert.equal(route.stops[0]!.place.cityId, 'city_poznan');
    assert.deepEqual(route.stops[0]!.place.categoryIds.length, 1);
  });

  it('draws the line through the stops as [longitude, latitude]', () => {
    const walk = buildWalk(answer({ stops: ['P1', 'P2'] }), catalog, CENTER)!;
    const route = toGeneratedRoute(city, walk, 'Spacer');

    assert.equal(route.geometry.type, 'LineString');
    assert.deepEqual(
      route.geometry.coordinates,
      walk.places.map((stop) => [stop.longitude, stop.latitude]),
    );
  });

  it('never sends empty text fields the contract forbids', () => {
    const walk = buildWalk(answer({ stops: ['P1', 'P2'] }), catalog, CENTER)!;
    const route = toGeneratedRoute(city, walk, 'Spacer');

    for (const stop of route.stops) {
      assert.ok(stop.place.description.length > 0);
      assert.ok(stop.place.address.length > 0);
    }
  });
});
