import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextStatusAfterQuiz,
  computeProgressStats,
  evaluateLocateGuess,
  filterPoolForQuiz,
  formatDistance,
  haversineMeters,
  normalizeText,
  pickQuizQuestion,
  searchStreets,
} from './streetLogic';
import type { ProgressMap, StreetRecord } from '../types/streets';

const SAMPLE_STREETS: StreetRecord[] = [
  { id: '1', name: 'Rue de Paris', postcode: '76600', lat: 49.4882, lng: 0.1074, importance: 0.8 },
  { id: '2', name: 'Avenue René Coty', postcode: '76600', lat: 49.4932, lng: 0.1145, importance: 0.78 },
  { id: '3', name: 'Rue Victor Hugo', postcode: '76600', lat: 49.491, lng: 0.111, importance: 0.75 },
  { id: '4', name: 'Boulevard de Strasbourg', postcode: '76600', lat: 49.4937, lng: 0.1195, importance: 0.74 },
  { id: '5', name: 'Avenue de Frileuse', postcode: '76610', lat: 49.5061, lng: 0.1322, importance: 0.72 },
  { id: '6', name: "Rue d'Estienne d'Orves", postcode: '76620', lat: 49.5082, lng: 0.0985, importance: 0.7 },
];

test('normalizeText strips accents and punctuation cleanly', () => {
  assert.equal(normalizeText('Avenue René Coty'), 'avenue rene coty');
  assert.equal(normalizeText("Rue d'Estienne-d'Orves"), 'rue d estienne d orves');
});

test('searchStreets matches accent-insensitively and filters by postcode', () => {
  const res = searchStreets(SAMPLE_STREETS, 'rene coty');
  assert.equal(res.length, 1);
  assert.equal(res[0].name, 'Avenue René Coty');

  const only76620 = searchStreets(SAMPLE_STREETS, 'rue', '76620');
  assert.equal(only76620.length, 1);
  assert.equal(only76620[0].postcode, '76620');
});

test('haversineMeters and formatDistance compute realistic distances', () => {
  const same = haversineMeters({ lat: 49.4944, lng: 0.1079 }, { lat: 49.4944, lng: 0.1079 });
  assert.equal(same, 0);

  const dist = haversineMeters({ lat: 49.4882, lng: 0.1074 }, { lat: 49.4932, lng: 0.1145 });
  assert.ok(dist > 700 && dist < 820, `Expected ~756m, got ${dist}`);
  assert.equal(formatDistance(240), '240 m');
  assert.equal(formatDistance(1450), '1,5 km');
});

test('pickQuizQuestion builds 4 unique choices including target and prefers same postcode', () => {
  const pool = SAMPLE_STREETS.filter((s) => s.postcode === '76600');
  const q = pickQuizQuestion(pool, SAMPLE_STREETS, 'identify', '1', () => 0.25);
  assert.ok(q);
  assert.notEqual(q.target.id, '1');
  assert.equal(q.options.length, 4);
  assert.ok(q.options.some((o) => o.id === q.target.id));
  assert.equal(new Set(q.options.map((o) => o.id)).size, 4);
  assert.ok(q.options.every((o) => o.postcode === '76600'));
});

test('evaluateLocateGuess awards exact on name match or <=110m, close on <=260m', () => {
  const target = SAMPLE_STREETS[0];
  const byName = evaluateLocateGuess(target, { lat: 49.5, lng: 0.12 }, 'Rue de Paris');
  assert.equal(byName.isCorrect, true);

  const byDist = evaluateLocateGuess(target, { lat: 49.4885, lng: 0.1075 }, 'Autre rue');
  assert.equal(byDist.isCorrect, true);

  const close = evaluateLocateGuess(target, { lat: 49.4898, lng: 0.1075 }, 'Autre rue');
  assert.equal(close.isCorrect, false);
  assert.equal(close.isClose, true);

  const far = evaluateLocateGuess(target, { lat: 49.505, lng: 0.14 }, 'Autre rue');
  assert.equal(far.isCorrect, false);
  assert.equal(far.isClose, false);
});

test('filterPoolForQuiz and computeProgressStats track mastery accurately', () => {
  const progress: ProgressMap = {
    '1': { street: SAMPLE_STREETS[0], status: 'mastered', attempts: 3, correct: 3, lastReviewedAt: '2026-01-01' },
    '2': { street: SAMPLE_STREETS[1], status: 'learning', attempts: 1, correct: 1, lastReviewedAt: '2026-01-01' },
    '3': { street: SAMPLE_STREETS[2], status: 'to_review', attempts: 2, correct: 0, lastReviewedAt: '2026-01-01' },
  };
  const reviewPool = filterPoolForQuiz(SAMPLE_STREETS, progress, 'review');
  assert.equal(reviewPool.length, 2);
  assert.ok(!reviewPool.some((s) => s.id === '1'));

  const stats = computeProgressStats(SAMPLE_STREETS, progress);
  assert.equal(stats.discovered, 3);
  assert.equal(stats.mastered, 1);
  assert.equal(stats.learning, 1);
  assert.equal(stats.toReview, 1);
  assert.equal(stats.masteryPct, 17);

  assert.equal(computeNextStatusAfterQuiz(undefined, true), 'learning');
  assert.equal(computeNextStatusAfterQuiz('learning', true), 'mastered');
  assert.equal(computeNextStatusAfterQuiz('mastered', false), 'to_review');
});

test('computeTrainingRank scales smoothly with mastered streets and quiz wins', async () => {
  const { computeTrainingRank } = await import('./streetLogic');
  const start = computeTrainingRank(0, 0);
  assert.equal(start.title, 'Jeune Sapeur');
  assert.equal(start.xp, 0);
  assert.equal(start.nextXp, 50);

  const sapeur = computeTrainingRank(2, 3); // 40 + 30 = 70 XP
  assert.equal(sapeur.title, 'Sapeur');
  assert.equal(sapeur.xp, 70);
  assert.equal(sapeur.nextXp, 150);

  const top = computeTrainingRank(100, 100);
  assert.equal(top.title, 'Capitaine');
  assert.equal(top.nextXp, null);
  assert.equal(top.progressPct, 100);
});

test('getPathsBounds, computePathsLengthMeters, and getFarthestEndpoints handle multi-segment streets', async () => {
  const { computePathsLengthMeters, getFarthestEndpoints, getPathsBounds } = await import(
    './streetLogic'
  );
  const paths = [
    [
      { lat: 49.493, lng: 0.11 },
      { lat: 49.493, lng: 0.115 },
    ],
    [
      { lat: 49.493, lng: 0.115 },
      { lat: 49.493, lng: 0.122 },
    ],
  ];

  const bounds = getPathsBounds(paths);
  assert.ok(bounds);
  assert.equal(bounds.west, 0.11);
  assert.equal(bounds.east, 0.122);

  const length = computePathsLengthMeters(paths);
  assert.ok(length > 800 && length < 950, `Expected ~868m, got ${length}`);

  const endpoints = getFarthestEndpoints(paths);
  assert.ok(endpoints);
  const lngs = endpoints.map((e) => e.lng).sort((a, b) => a - b);
  assert.deepEqual(lngs, [0.11, 0.122]);

  assert.equal(getPathsBounds([]), null);
  assert.equal(getFarthestEndpoints([[{ lat: 49.49, lng: 0.11 }]]), null);
});
