import {
  AlertCircle,
  ClipboardCheck,
  LoaderCircle,
  RotateCcw,
} from 'lucide-react';
import { saveEvaluationRecord } from '../data/evaluationHistory.js';
import {
  buildSubmittedAnswers,
  MODEL_PROVIDERS,
} from '../data/providers.js';
import VerdictBadge from '../components/VerdictBadge.jsx';

const criteria = [
  { key: 'accuracy', label: 'Accuracy' },
  { key: 'relevance', label: 'Relevance' },
  { key: 'completeness', label: 'Completeness' },
  { key: 'clarity', label: 'Clarity' },
];
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const VERDICTS = ['correct', 'partially_correct', 'incorrect'];

function isValidVerdict(verdict) {
  return VERDICTS.includes(verdict);
}

function isValidResult(result) {
  return (
    result &&
    typeof result.modelName === 'string' &&
    isValidVerdict(result.verdict) &&
    Number.isFinite(result.totalScore) &&
    criteria.every(
      ({ key }) =>
        Number.isFinite(result.scores?.[key]) &&
        typeof result.explanations?.[key] === 'string'
    )
  );
}

function matchesResult(left, right) {
  return (
    left.modelName === right.modelName &&
    left.verdict === right.verdict &&
    left.totalScore === right.totalScore &&
    criteria.every(
      ({ key }) =>
        left.scores[key] === right.scores[key] &&
        left.explanations[key] === right.explanations[key]
    )
  );
}

function isValidEvaluation(data, answerCount) {
  return (
    Array.isArray(data?.results) &&
    data.results.length === answerCount &&
    data.results.every(isValidResult) &&
    isValidResult(data.bestAnswer) &&
    data.results.some((result) => matchesResult(result, data.bestAnswer))
  );
}

function Evaluate({
  evaluateState,
  setEvaluateState,
  evaluationInFlight,
}) {
  const {
    question,
    answers,
    evaluation,
    submittedAnswers,
    loading,
    error,
    storageWarning,
  } = evaluateState;

  function updateAnswer(provider, value) {
    setEvaluateState((current) => ({
      ...current,
      answers: { ...current.answers, [provider]: value },
      evaluation: null,
      error: '',
      storageWarning: '',
    }));
  }

  function clearForm() {
    if (evaluationInFlight.current) return;

    setEvaluateState((current) => ({
      ...current,
      question: '',
      answers: Object.fromEntries(
        MODEL_PROVIDERS.map((provider) => [provider, ''])
      ),
      evaluation: null,
      submittedAnswers: [],
      error: '',
      storageWarning: '',
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (evaluationInFlight.current) return;

    const requestAnswers = buildSubmittedAnswers(answers);

    setEvaluateState((current) => ({
      ...current,
      error: '',
      storageWarning: '',
      evaluation: null,
    }));

    if (requestAnswers.length < 2) {
      setEvaluateState((current) => ({
        ...current,
        error: 'Enter answers for at least two providers before evaluating.',
      }));
      return;
    }

    evaluationInFlight.current = true;
    setEvaluateState((current) => ({ ...current, loading: true }));
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/judge/evaluate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: question.trim(),
            answers: requestAnswers,
          }),
        }
      );

      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error('The backend returned an unreadable response.');
      }

      if (!response.ok) {
        throw new Error(
          data?.error || `Evaluation failed with status ${response.status}.`
        );
      }

      if (!isValidEvaluation(data, requestAnswers.length)) {
        throw new Error('The backend returned an unexpected evaluation response.');
      }
      setEvaluateState((current) => ({
        ...current,
        submittedAnswers: requestAnswers,
        evaluation: data,
      }));
      try {
        saveEvaluationRecord({
          question: question.trim(),
          answers: requestAnswers,
          evaluation: data,
        });
      } catch (storageError) {
        console.error('Could not save evaluation history.', storageError);
        setEvaluateState((current) => ({
          ...current,
          storageWarning:
            'Results are available, but this evaluation could not be saved to browser history.',
        }));
      }
    } catch (requestError) {
      setEvaluateState((current) => ({
        ...current,
        error:
          requestError instanceof TypeError
            ? 'Could not reach the backend. Check that it is running and try again.'
            : requestError instanceof Error
              ? requestError.message
              : String(requestError),
      }));
    } finally {
      evaluationInFlight.current = false;
      setEvaluateState((current) => ({ ...current, loading: false }));
    }
  }

  return (
    <section className="evaluate-page">
      <header className="evaluate-header">
        <h1>Evaluate</h1>
        <div className="muted">Compare answers from multiple models</div>
      </header>

      <form
        className="evaluate-form"
        onSubmit={handleSubmit}
        aria-busy={loading}
      >
        <div className="card evaluate-question">
          <label htmlFor="evaluation-question">Question</label>
          <textarea
            id="evaluation-question"
            rows="3"
            placeholder="What did you ask the models?"
            value={question}
            onChange={(event) => {
              setEvaluateState((current) => ({
                ...current,
                question: event.target.value,
                evaluation: null,
                error: '',
                storageWarning: '',
              }));
            }}
            disabled={loading}
            required
          />
        </div>

        <div className="evaluate-answers">
          {MODEL_PROVIDERS.map((provider) => (
            <div className="card evaluate-answer" key={provider}>
              <label htmlFor={`answer-${provider}`}>{provider}</label>
              <textarea
                id={`answer-${provider}`}
                rows="8"
                placeholder={`Paste the answer text for ${provider}`}
                value={answers[provider]}
                onChange={(event) =>
                  updateAnswer(provider, event.target.value)
                }
                disabled={loading}
              />
            </div>
          ))}
        </div>

        <div className="evaluate-actions">
          <button className="primary-button" type="submit" disabled={loading}>
            {loading ? (
              <LoaderCircle className="loading-icon" size={17} aria-hidden="true" />
            ) : (
              <ClipboardCheck size={17} aria-hidden="true" />
            )}
            {loading ? 'Evaluating…' : 'Evaluate'}
          </button>
          <button
            className="secondary-button"
            type="button"
            onClick={clearForm}
            disabled={loading}
          >
            <RotateCcw size={17} aria-hidden="true" />
            Clear Form
          </button>
        </div>
      </form>

      <section className="evaluate-results" aria-live="polite">
        <h2>Results</h2>
        {storageWarning && (
          <div className="card evaluate-error" role="status">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{storageWarning}</span>
          </div>
        )}
        {loading ? (
          <div className="card evaluate-empty">
            Evaluating answers…
          </div>
        ) : error ? (
          <div className="card evaluate-error" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : !evaluation ? (
          <div className="card evaluate-empty">
            Submit your answers to see evaluation results here.
          </div>
        ) : (
          <>
            <div className="evaluate-results-grid">
              {evaluation.results.map((result, index) => (
                <div className="card result-card" key={index}>
                  <div className="top">
                    <div className="result-model-heading">
                      <strong>{result.modelName}</strong>
                      <VerdictBadge verdict={result.verdict} />
                    </div>
                    <span className="big">{result.totalScore} / 40</span>
                  </div>
                  <div className="criteria-list">
                    {criteria.map(({ key, label }) => (
                      <div className="criterion-row" key={key}>
                        <div className="criterion-title">
                          <span>{label}</span>
                          <strong>{result.scores[key]} / 10</strong>
                        </div>
                        <div className="muted">{result.explanations[key]}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="card best-answer">
              <h2>Best-performing answer</h2>
              <strong>
                {evaluation.bestAnswer.modelName} · {evaluation.bestAnswer.totalScore} / 40
              </strong>
              <VerdictBadge verdict={evaluation.bestAnswer.verdict} />
              <p>
                {submittedAnswers[
                  evaluation.results.findIndex((result) =>
                    matchesResult(result, evaluation.bestAnswer)
                  )
                ]?.answer}
              </p>
            </div>
          </>
        )}
      </section>
    </section>
  );
}

export default Evaluate;
