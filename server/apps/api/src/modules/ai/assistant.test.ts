import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Place } from '../planner/plan.ts';
import {
  MalformedAnswerError,
  buildCatalog,
  buildSystemPrompt,
  buildWalk,
  cleanReply,
  cleanSuggestions,
  parseAnswer,
  toModelTurns,
  type ModelAnswer,
} from './assistant.ts';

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
