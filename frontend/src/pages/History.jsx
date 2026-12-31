import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  Trash2,
} from 'lucide-react';
import {
  deleteEvaluationRecord,
  filterEvaluationHistory,
  readEvaluationHistory,
} from '../data/evaluationHistory.js';
import VerdictBadge from '../components/VerdictBadge.jsx';

const CRITERIA = [
  { key: 'accuracy', label: 'Accuracy' },
  { key: 'relevance', label: 'Relevance' },
  { key: 'completeness', label: 'Completeness' },
  { key: 'clarity', label: 'Clarity' },
];

function getRecordScores(record) {
  if (record.mode === 'consistency') {
    return record.consistency.comparison.map((model) => ({
      modelName: model.modelName,
      totalScore: model.totalScore.average,
      verdict: model.verdict,
    }));
  }

  return record.results.map(({ modelName, totalScore, verdict }) => ({
    modelName,
    totalScore,
    verdict,
  }));
}

function findBestAnswerIndex(results, bestAnswer) {
  return results.findIndex(
    (result) =>
      result.modelName === bestAnswer.modelName &&
      result.verdict === bestAnswer.verdict &&
      result.totalScore === bestAnswer.totalScore &&
      CRITERIA.every(
        ({ key }) =>
          result.scores[key] === bestAnswer.scores[key] &&
          result.explanations[key] === bestAnswer.explanations[key]
      )
  );
}

function ScoreDetails({ result }) {
  return (
    <div className="history-criteria">
      {CRITERIA.map(({ key, label }) => (
        <div className="history-criterion" key={key}>
          <div className="history-criterion-heading">
            <strong>{label}</strong>
            <span>{result.scores[key]} / 10</span>
          </div>
          <p className="muted">{result.explanations[key]}</p>
        </div>
      ))}
    </div>
  );
}

function HistoryDetails({ record }) {
  const bestResultIndex =
    record.mode === 'normal'
      ? record.bestAnswer
        ? findBestAnswerIndex(record.results, record.bestAnswer)
        : record.results.reduce(
            (bestIndex, result, index, results) =>
              result.totalScore > results[bestIndex].totalScore
                ? index
                : bestIndex,
            0
          )
      : -1;

  return (
    <section className="card history-details" aria-label="Evaluation details">
      <header className="history-details-header">
        <div>
          <h2>Evaluation details</h2>
          <div className="muted">
            {record.mode === 'consistency'
              ? 'Consistency evaluation'
              : 'Normal evaluation'}
            {' · '}
            {new Date(record.createdAt).toLocaleString()}
          </div>
        </div>
      </header>

      <section className="history-detail-section">
        <h3>Question</h3>
        <p className="history-question">{record.question}</p>
      </section>

      <section className="history-detail-section">
        <h3>Submitted answers</h3>
        <div className="grid two history-answer-grid">
          {record.answers.map((answer, index) => (
            <article className="card history-answer-card" key={`${answer.modelName}-${index}`}>
              <h4>{answer.modelName}</h4>
              <p>{answer.answer}</p>
            </article>
          ))}
        </div>
      </section>

      {record.mode === 'normal' ? (
        <>
          <section className="history-detail-section">
            <h3>Model scores</h3>
            <div className="grid two history-result-grid">
              {record.results.map((result, index) => (
                <article
                  className="card history-result-card"
                  key={`${result.modelName}-${index}`}
                >
                  <div className="history-result-heading">
                    <div className="result-model-heading">
                      <h4>{result.modelName}</h4>
                      <VerdictBadge verdict={result.verdict} />
                    </div>
                    <strong>{result.totalScore} / 40</strong>
                  </div>
                  <ScoreDetails result={result} />
                </article>
              ))}
            </div>
          </section>

          <section className="card best-answer history-best-answer">
            <h3>Best-performing answer · {record.results[bestResultIndex].modelName}</h3>
            <div className="muted">
              {record.results[bestResultIndex].totalScore} / 40
            </div>
            <VerdictBadge verdict={record.results[bestResultIndex].verdict} />
            <p>{record.answers[bestResultIndex].answer}</p>
          </section>
        </>
      ) : (
        <>
          {record.consistency.runs.map((run) => {
            const bestIndex = findBestAnswerIndex(run.results, run.bestAnswer);

            return (
              <section className="history-detail-section history-run" key={run.run}>
                <h3>Run {run.run}</h3>
                <div className="grid two history-result-grid">
                  {run.results.map((result, index) => (
                    <article
                      className="card history-result-card"
                      key={`${result.modelName}-${index}`}
                    >
                      <div className="history-result-heading">
                        <div className="result-model-heading">
                          <h4>{result.modelName}</h4>
                          <VerdictBadge verdict={result.verdict} />
                        </div>
                        <strong>{result.totalScore} / 40</strong>
                      </div>
                      <ScoreDetails result={result} />
                    </article>
                  ))}
                </div>
                <section className="card best-answer history-best-answer">
                  <h4>Best-performing answer · {run.bestAnswer.modelName}</h4>
                  <div className="muted">{run.bestAnswer.totalScore} / 40</div>
                  <VerdictBadge verdict={run.bestAnswer.verdict} />
                  {bestIndex >= 0 ? (
                    <p>{record.answers[bestIndex].answer}</p>
                  ) : (
                    <p className="muted">
                      The answer text for this result is not available.
                    </p>
                  )}
                </section>
              </section>
            );
          })}

          <section className="history-detail-section">
            <h3>Run comparison</h3>
            <p className="muted">
              Score differences compare the two runs; a smaller difference means
              more consistent scores.
            </p>
            <div className="grid two history-comparison-grid">
              {record.consistency.comparison.map((model) => (
                <article className="card history-comparison-card" key={model.modelName}>
                  <div className="result-model-heading">
                    <h4>{model.modelName}</h4>
                    <VerdictBadge verdict={model.verdict} />
                  </div>
                  <div className="scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Score</th>
                          <th>Run 1</th>
                          <th>Run 2</th>
                          <th>Average</th>
                          <th>Difference</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Total</td>
                          {model.totalScore.runScores.map((score, index) => (
                            <td key={index}>{score.toFixed(2)}</td>
                          ))}
                          <td>{model.totalScore.average.toFixed(2)}</td>
                          <td>{model.totalScore.difference.toFixed(2)}</td>
                        </tr>
                        {CRITERIA.map(({ key, label }) => (
                          <tr key={key}>
                            <td>{label}</td>
                            {model.scores[key].runScores.map((score, index) => (
                              <td key={index}>{score.toFixed(2)}</td>
                            ))}
                            <td>{model.scores[key].average.toFixed(2)}</td>
                            <td>{model.scores[key].difference.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </section>
  );
}

function History() {
  const [records, setRecords] = useState(readEvaluationHistory);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const deleteDialogRef = useRef(null);

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (pendingDelete && dialog && !dialog.open) {
      dialog.showModal();
    }
  }, [pendingDelete]);

  const newestFirst = [...records].sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)
  );
  const visibleRecords = filterEvaluationHistory(newestFirst, search);
  const selectedRecord = visibleRecords.find((record) => record.id === selectedId);

  function confirmDelete() {
    if (!pendingDelete) return;
    try {
      const deleted = deleteEvaluationRecord(pendingDelete.id);
      if (!deleted) {
        setError('This evaluation was not found in saved history.');
        return;
      }
      setRecords((current) =>
        current.filter((item) => item.id !== pendingDelete.id)
      );
      setSelectedId((current) =>
        current === pendingDelete.id ? null : current
      );
      setError('');
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete this evaluation.');
    } finally {
      setPendingDelete(null);
    }
  }

  return (
    <section className="history-page">
      <header className="history-header">
        <h1>History</h1>
        <div className="muted">Review saved evaluations and results</div>
      </header>

      <label className="card history-search">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Search by question or provider</span>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search questions or providers..."
        />
      </label>

      {error ? (
        <div className="history-error" role="alert">
          {error}
        </div>
      ) : null}

      {records.length === 0 ? (
        <div className="card history-empty">
          <h2>No evaluations yet</h2>
          <p className="muted">
            Completed evaluations will appear here.
          </p>
        </div>
      ) : visibleRecords.length === 0 ? (
        <div className="card history-empty">
          <h2>No matching evaluations</h2>
          <p className="muted">Try a different question or provider name.</p>
        </div>
      ) : (
        <div className="history-list">
          {visibleRecords.map((record) => {
            const isSelected = selectedId === record.id;
            const scores = getRecordScores(record);
            const isConsistency = record.mode === 'consistency';

            return (
              <article className="card history-entry" key={record.id}>
                <div className="history-entry-heading">
                  <div className="history-entry-content">
                    <div className="history-badges">
                      <span className={`history-mode ${isConsistency ? 'consistency' : ''}`}>
                        {isConsistency ? 'Consistency' : 'Normal'}
                      </span>
                      <span className="muted">
                        {new Date(record.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <h2>{record.question}</h2>
                    <div className="muted history-providers">
                      Providers: {record.answers.map((answer) => answer.modelName).join(', ')}
                    </div>
                    <div className="history-summary-scores">
                      {scores.map((score, index) => (
                        <span key={`${score.modelName}-${index}`}>
                          <strong>{score.modelName}</strong>
                          {score.verdict ? (
                            <>
                              {' · '}
                              {score.verdict.replace('_', ' ')}
                            </>
                          ) : null}
                          {': '}
                          {score.totalScore.toFixed(1)} / 40
                          {isConsistency ? ' average' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="history-entry-actions">
                    <button
                      className="button secondary history-view-button"
                      type="button"
                      aria-expanded={isSelected}
                      onClick={() => setSelectedId(isSelected ? null : record.id)}
                    >
                      {isSelected ? 'Close details' : 'View details'}
                      {isSelected ? (
                        <ChevronUp size={16} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={16} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      className="button secondary history-delete-button"
                      type="button"
                      onClick={() => setPendingDelete(record)}
                      aria-label={`Delete evaluation: ${record.question}`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                      Delete
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {selectedRecord ? <HistoryDetails record={selectedRecord} /> : null}

      {pendingDelete ? (
        <dialog
          ref={deleteDialogRef}
          className="history-delete-dialog"
          aria-labelledby="delete-dialog-title"
          aria-describedby="delete-dialog-description"
          onCancel={(event) => {
            event.preventDefault();
            setPendingDelete(null);
          }}
        >
          <div className="history-delete-dialog-content">
            <div className="history-delete-dialog-icon" aria-hidden="true">
              <Trash2 size={20} />
            </div>
            <h2 id="delete-dialog-title">Delete evaluation?</h2>
            <p id="delete-dialog-description">
              This will permanently remove “{pendingDelete.question}” from your
              saved history. This action cannot be undone.
            </p>
            <div className="history-delete-dialog-actions">
              <button
                className="history-delete-cancel"
                type="button"
                autoFocus
                onClick={() => setPendingDelete(null)}
              >
                Cancel
              </button>
              <button
                className="history-delete-confirm"
                type="button"
                onClick={confirmDelete}
              >
                Delete evaluation
              </button>
            </div>
          </div>
        </dialog>
      ) : null}
    </section>
  );
}

export default History;
