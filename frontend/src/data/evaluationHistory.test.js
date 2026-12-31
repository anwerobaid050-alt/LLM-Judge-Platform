import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDashboardData,
  readEvaluationHistory,
  saveEvaluationRecord,
} from './evaluationHistory.js';

const STORAGE_KEY = 'llm-judge-evaluation-history';

function createResult(modelName, score) {
  const scores = {
    accuracy: score,
    relevance: score,
    completeness: score,
    clarity: score,
  };
  const explanations = {
    accuracy: 'Accurate.',
    relevance: 'Relevant.',
    completeness: 'Complete.',
    clarity: 'Clear.',
  };

  return {
    modelName,
    scores,
    explanations,
    totalScore: score * 4,
  };
}

function installStorage(initialValue) {
  const values = new Map([[STORAGE_KEY, initialValue]]);
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
  };
  return values;
}

test('saving preserves older and unrecognized history records verbatim', () => {
  const olderRecord = {
    id: 'older-record',
    createdAt: '2024-01-01T00:00:00.000Z',
    question: 'Legacy question',
    answers: [
      { modelName: 'Old model A', answer: 'First response' },
      { modelName: 'Old model B', answer: 'Second response' },
    ],
    results: [createResult('Old model A', 8), createResult('Old model B', 7)],
  };
  const legacyConsistencyRecord = {
    id: 'legacy-consistency-record',
    createdAt: '2024-02-01T00:00:00.000Z',
    question: 'Legacy consistency question',
    answers: [
      { modelName: 'Old model A', answer: 'First response' },
      { modelName: 'Old model B', answer: 'Second response' },
    ],
    mode: 'consistency',
    consistency: { legacyPayload: true },
  };
  const unrecognizedRecord = {
    id: 'older-opaque-record',
    formatVersion: 1,
    savedPayload: { preserved: true },
  };
  const values = installStorage(
    JSON.stringify([olderRecord, legacyConsistencyRecord, unrecognizedRecord])
  );

  assert.equal(readEvaluationHistory().length, 1);
  assert.equal(readEvaluationHistory()[0].results[0].verdict, undefined);
  saveEvaluationRecord({
    question: 'New question',
    answers: [
      { modelName: 'ChatGPT', answer: 'One' },
      { modelName: 'Gemini', answer: 'Two' },
    ],
    evaluation: {
      results: [createResult('ChatGPT', 9), createResult('Gemini', 8)],
      bestAnswer: createResult('ChatGPT', 9),
    },
  });

  const saved = JSON.parse(values.get(STORAGE_KEY));
  assert.equal(saved.length, 4);
  assert.deepEqual(saved[1], olderRecord);
  assert.deepEqual(saved[2], legacyConsistencyRecord);
  assert.deepEqual(saved[3], unrecognizedRecord);
});

test('saving refuses to overwrite unreadable history', () => {
  const malformedHistory = '[not-json';
  const values = installStorage(malformedHistory);

  assert.throws(
    () =>
      saveEvaluationRecord({
        question: 'New question',
        answers: [
          { modelName: 'ChatGPT', answer: 'One' },
          { modelName: 'Gemini', answer: 'Two' },
        ],
        evaluation: {
          results: [createResult('ChatGPT', 9), createResult('Gemini', 8)],
          bestAnswer: createResult('ChatGPT', 9),
        },
      }),
    /unreadable/
  );
  assert.equal(values.get(STORAGE_KEY), malformedHistory);
});

test('dashboard ranks new results by verdict and legacy results by score', () => {
  const createRecord = (results) => ({
    id: 'evaluation',
    createdAt: '2026-01-01T00:00:00.000Z',
    question: 'Question',
    mode: 'normal',
    results,
  });
  const rankedData = buildDashboardData([
    createRecord([
      { modelName: 'ChatGPT', totalScore: 10, verdict: 'correct' },
      { modelName: 'Gemini', totalScore: 30, verdict: 'incorrect' },
    ]),
  ]);

  assert.equal(
    rankedData.modelPerformance.find((model) => model.name === 'ChatGPT').wins,
    1
  );
  assert.equal(
    rankedData.modelPerformance.find((model) => model.name === 'Gemini').wins,
    0
  );

  const legacyData = buildDashboardData([
    createRecord([
      { modelName: 'ChatGPT', totalScore: 10 },
      { modelName: 'Gemini', totalScore: 30 },
    ]),
  ]);
  assert.equal(
    legacyData.modelPerformance.find((model) => model.name === 'Gemini').wins,
    1
  );
});
