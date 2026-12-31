import {
  LEGACY_MODEL_NAME,
  MODEL_COLORS,
  MODEL_PROVIDERS,
  normalizeModelName,
} from './providers.js';

const STORAGE_KEY = 'llm-judge-evaluation-history';
const CRITERIA = ['accuracy', 'relevance', 'completeness', 'clarity'];
const MODEL_ORDER = [...MODEL_PROVIDERS, LEGACY_MODEL_NAME];
const VERDICT_RANK = {
  incorrect: 0,
  partially_correct: 1,
  correct: 2,
};
const VALID_VERDICTS = Object.keys(VERDICT_RANK);

function sortModels(models) {
  return models.sort(
    ([left], [right]) =>
      MODEL_ORDER.indexOf(left) - MODEL_ORDER.indexOf(right)
  );
}

function isValidResult(result) {
  return (
    result &&
    typeof result.modelName === 'string' &&
    result.modelName.trim() &&
    (result.verdict === undefined || VALID_VERDICTS.includes(result.verdict)) &&
    Number.isFinite(result.totalScore) &&
    result.totalScore >= 0 &&
    result.totalScore <= 40 &&
    CRITERIA.every(
      (key) =>
        Number.isFinite(result.scores?.[key]) &&
        result.scores[key] >= 0 &&
        result.scores[key] <= 10 &&
        typeof result.explanations?.[key] === 'string' &&
        result.explanations[key].trim()
    ) &&
    Math.abs(
      result.totalScore -
        CRITERIA.reduce((sum, key) => sum + result.scores[key], 0)
    ) < 0.001
  );
}

function matchesResult(left, right) {
  return (
    left.modelName === right.modelName &&
    left.verdict === right.verdict &&
    left.totalScore === right.totalScore &&
    CRITERIA.every(
      (key) =>
        left.scores[key] === right.scores[key] &&
        left.explanations[key] === right.explanations[key]
    )
  );
}

function isValidHistoryRecord(record) {
  if (
    !record ||
    typeof record.id !== 'string' ||
    !record.id.trim() ||
    typeof record.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(record.createdAt)) ||
    typeof record.question !== 'string' ||
    !record.question.trim() ||
    !Array.isArray(record.answers) ||
    record.answers.length < 2 ||
    !record.answers.every(
      (answer) =>
        typeof answer?.modelName === 'string' &&
        answer.modelName.trim() &&
        typeof answer.answer === 'string' &&
        answer.answer.trim()
    )
  ) {
    return false;
  }

  if (record.mode === 'normal' || record.mode === undefined) {
    const validResults = (
      Array.isArray(record.results) &&
      record.results.length === record.answers.length &&
      record.results.every(
        (result, index) =>
          isValidResult(result) &&
          result.modelName === record.answers[index].modelName
      )
    );
    return (
      validResults &&
      (record.bestAnswer === undefined ||
        (isValidResult(record.bestAnswer) &&
          record.results.some((result) =>
            matchesResult(result, record.bestAnswer)
          )))
    );
  }

  return false;
}

export function readEvaluationHistory() {
  try {
    return readStoredHistory().filter(isValidHistoryRecord);
  } catch (error) {
    console.warn('Could not read saved evaluation history.', error);
    return [];
  }
}

function readStoredHistory() {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (!stored) return [];

  let records;
  try {
    records = JSON.parse(stored);
  } catch {
    throw new Error('Saved evaluation history is unreadable; nothing was changed.');
  }

  if (!Array.isArray(records)) {
    throw new Error('Saved evaluation history is invalid; nothing was changed.');
  }

  return records;
}

export function filterEvaluationHistory(history, query) {
  const search = query.trim().toLowerCase();
  if (!search) return history;

  return history.filter((record) => {
    const searchableText = [
      record.question,
      ...record.answers.map((answer) => answer.modelName),
    ]
      .join(' ')
      .toLowerCase();
    return searchableText.includes(search);
  });
}

export function deleteEvaluationRecord(id) {
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (!stored) return false;

  let records;
  try {
    records = JSON.parse(stored);
  } catch {
    throw new Error('Saved evaluation history is unreadable; nothing was deleted.');
  }

  if (!Array.isArray(records)) {
    throw new Error('Saved evaluation history is invalid; nothing was deleted.');
  }

  const recordIndex = records.findIndex(
    (record) => record && record.id === id
  );
  if (recordIndex === -1) return false;

  const updatedRecords = [...records];
  updatedRecords.splice(recordIndex, 1);
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedRecords));
  return true;
}

export function saveEvaluationRecord({ question, answers, evaluation }) {
  const record = {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    createdAt: new Date().toISOString(),
    question,
    answers,
    mode: 'normal',
    results: evaluation.results,
    bestAnswer: evaluation.bestAnswer,
  };

  if (!isValidHistoryRecord(record)) {
    throw new Error('The evaluation result could not be saved because it is invalid.');
  }

  const history = readStoredHistory();
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...history]));
}

function getRecordScores(record) {
  const scores = record.results.map(({ modelName, totalScore, verdict }) => ({
    modelName,
    totalScore,
    verdict,
  }));
  const groupedScores = new Map();

  for (const score of scores) {
    const modelName = normalizeModelName(score.modelName);
    const values = groupedScores.get(modelName) || {
      totalScores: [],
      verdicts: [],
    };
    values.totalScores.push(score.totalScore);
    if (score.verdict !== undefined) values.verdicts.push(score.verdict);
    groupedScores.set(modelName, values);
  }

  return [...groupedScores.entries()].map(([modelName, values]) => {
    const hasConsistentVerdict =
      values.verdicts.length === values.totalScores.length &&
      values.verdicts.every((verdict) => verdict === values.verdicts[0]);

    return {
      modelName,
      totalScore: average(values.totalScores),
      ...(hasConsistentVerdict ? { verdict: values.verdicts[0] } : {}),
    };
  });
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function compareEvaluationRank(left, right) {
  const leftVerdictRank = VERDICT_RANK[left.verdict];
  const rightVerdictRank = VERDICT_RANK[right.verdict];

  if (
    leftVerdictRank !== undefined &&
    rightVerdictRank !== undefined &&
    leftVerdictRank !== rightVerdictRank
  ) {
    return leftVerdictRank - rightVerdictRank;
  }

  return left.totalScore - right.totalScore;
}

export function buildDashboardData(history) {
  const chronologicalHistory = [...history].reverse();
  const scoresByEvaluation = chronologicalHistory.map((record) => ({
    record,
    scores: getRecordScores(record),
  }));
  const evaluationScores = scoresByEvaluation.map(({ scores }) =>
    average(scores.map((score) => score.totalScore))
  );
  const models = new Map();
  let ties = 0;

  for (const { scores } of scoresByEvaluation) {
    const highestRanked = scores.reduce(
      (best, score) =>
        compareEvaluationRank(score, best) > 0 ? score : best,
      scores[0]
    );
    const winners = scores.filter(
      (score) => compareEvaluationRank(score, highestRanked) === 0
    );

    if (winners.length > 1) {
      ties += 1;
    } else {
      const model = models.get(winners[0].modelName) || {
        scores: [],
        wins: 0,
      };
      model.wins += 1;
      models.set(winners[0].modelName, model);
    }

    for (const score of scores) {
      const model = models.get(score.modelName) || {
        scores: [],
        wins: 0,
      };
      model.scores.push(score.totalScore);
      models.set(score.modelName, model);
    }
  }

  const modelPerformance = sortModels([...models.entries()]).map(([name, model]) => ({
    name,
    color: MODEL_COLORS[name] || MODEL_COLORS[LEGACY_MODEL_NAME],
    avg: average(model.scores),
    wins: model.wins,
  }));
  const leadingModel = modelPerformance.reduce(
    (leader, model) => (!leader || model.avg > leader.avg ? model : leader),
    null
  );
  const evaluationCount = history.length;
  const winShare = modelPerformance
    .map((model) => ({
      name: model.name,
      value: model.wins,
      percent: (model.wins / evaluationCount) * 100,
      color: model.color,
    }));

  if (ties > 0) {
    winShare.push({
      name: 'Ties',
      value: ties,
      percent: (ties / evaluationCount) * 100,
      color: '#66709c',
    });
  }

  const scoreTrend = scoresByEvaluation.map(({ record, scores }) => {
    const point = {
      date: record.createdAt,
      label: new Date(record.createdAt).toLocaleDateString(),
    };
    for (const score of scores) {
      point[score.modelName] = score.totalScore;
    }
    return point;
  });

  const recentEvaluations = [...history]
    .slice(0, 8)
    .map((record) => ({
      ...record,
      scores: getRecordScores(record),
    }));

  return {
    evaluationCount,
    averageScore: evaluationScores.length ? average(evaluationScores) : null,
    leadingModel: leadingModel?.name || null,
    ties,
    modelPerformance,
    scoreTrend,
    winShare,
    recentEvaluations,
  };
}

export function isFairComparisonRecord(record) {
  const participatingModels = new Set(
    (record.answers || [])
      .map((answer) =>
        typeof answer?.modelName === 'string'
          ? normalizeModelName(answer.modelName)
          : null
      )
      .filter(Boolean)
  );

  return MODEL_PROVIDERS.every((provider) =>
    participatingModels.has(provider)
  );
}

export function buildComparisonData(history) {
  const criteria = [
    { key: 'accuracy', label: 'Accuracy' },
    { key: 'relevance', label: 'Relevance' },
    { key: 'completeness', label: 'Completeness' },
    { key: 'clarity', label: 'Clarity' },
  ];
  const modelScores = new Map();

  for (const record of history) {
    const recordModels = new Map();
    const results = record.results.map((result) => ({
      modelName: normalizeModelName(result.modelName),
      totalScore: result.totalScore,
      scores: result.scores,
    }));

    for (const result of results) {
      const current = recordModels.get(result.modelName) || {
        totalScores: [],
        criteriaScores: Object.fromEntries(
          criteria.map(({ key }) => [key, []])
        ),
      };
      current.totalScores.push(result.totalScore);
      for (const { key } of criteria) {
        current.criteriaScores[key].push(result.scores[key]);
      }
      recordModels.set(result.modelName, current);
    }

    for (const [name, recordModel] of recordModels) {
      const model = modelScores.get(name) || {
        totalScores: [],
        criteriaScores: Object.fromEntries(
          criteria.map(({ key }) => [key, []])
        ),
        evaluationCount: 0,
      };
      model.totalScores.push(average(recordModel.totalScores));
      for (const { key } of criteria) {
        model.criteriaScores[key].push(average(recordModel.criteriaScores[key]));
      }
      model.evaluationCount += 1;
      modelScores.set(name, model);
    }
  }

  const models = sortModels([...modelScores.entries()]).map(([name, scores], index) => ({
    name,
    chartKey: `model-${index}`,
    color: MODEL_COLORS[name] || MODEL_COLORS[LEGACY_MODEL_NAME],
    evaluationCount: scores.evaluationCount,
    averageTotalScore: average(scores.totalScores),
    averageCriteriaScores: Object.fromEntries(
      criteria.map(({ key }) => [key, average(scores.criteriaScores[key])])
    ),
  }));

  return {
    evaluationCount: history.length,
    criteria,
    models,
    criteriaScores: criteria.map((criterion) => ({
      criterion: criterion.label,
      ...Object.fromEntries(
        models.map((model) => [
          model.chartKey,
          model.averageCriteriaScores[criterion.key],
        ])
      ),
    })),
  };
}
