import { useState } from 'react';
import { BarChart3, Gauge, Scale, Trophy } from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildDashboardData,
  compareEvaluationRank,
  isFairComparisonRecord,
  readEvaluationHistory,
} from '../data/evaluationHistory.js';
import { MODEL_COLORS, MODEL_PROVIDERS } from '../data/providers.js';
import VerdictBadge from '../components/VerdictBadge.jsx';

function formatEvaluationDate(value) {
  const date = new Date(value);
  const dayAndMonth = date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
  const time = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  return `${dayAndMonth}, ${time}`;
}

function Dashboard() {
  const [history] = useState(readEvaluationHistory);
  const dashboard = buildDashboardData(history);
  const fairHistory = history.filter(isFairComparisonRecord);
  const [performanceDataset, setPerformanceDataset] = useState('fair');
  const [trendDataset, setTrendDataset] = useState('fair');
  const performanceIsFair = performanceDataset === 'fair';
  const trendIsFair = trendDataset === 'fair';
  const performanceHistory = performanceIsFair ? fairHistory : history;
  const trendHistory = trendIsFair ? fairHistory : history;
  const performanceData = buildDashboardData(performanceHistory);
  const rankedModels = [...performanceData.modelPerformance].sort(
    (left, right) => right.avg - left.avg
  );
  const trendData = buildDashboardData(trendHistory);
  const datasetOptions = [
    { value: 'fair', label: 'Fair Comparison' },
    { value: 'all', label: 'All Evaluations' },
  ];
  const overview = [
    {
      label: 'Total Evaluations',
      value: dashboard.evaluationCount,
      detail: dashboard.evaluationCount === 0 ? 'No evaluations yet' : 'Completed evaluations',
      icon: BarChart3,
    },
    {
      label: 'Average Score',
      value:
        dashboard.averageScore === null
          ? '—'
          : `${dashboard.averageScore.toFixed(1)} / 40`,
      detail: dashboard.averageScore === null ? 'No scores yet' : 'Average total score',
      icon: Gauge,
    },
    {
      label: 'Leading Model',
      value: dashboard.leadingModel || '—',
      detail: dashboard.leadingModel ? 'Highest average score' : 'No rankings yet',
      icon: Trophy,
    },
    {
      label: 'Total Ties',
      value: dashboard.ties,
      detail: dashboard.evaluationCount === 0 ? 'No evaluations yet' : 'Tied evaluations',
      icon: Scale,
    },
  ];

  return (
    <section className="dashboard">
      <header className="dashboard-header">
        <h1>Dashboard</h1>
        <div className="muted">AI Answer Evaluation Platform</div>
      </header>

      <div className="grid four">
        {overview.map((item) => {
          const Icon = item.icon;
          return (
            <div className="card overview-card" key={item.label}>
              <div className="overview-label">
                <Icon size={18} strokeWidth={2} aria-hidden="true" />
                <span className="muted">{item.label}</span>
              </div>
              <div className="big">{item.value}</div>
              <div className="muted">{item.detail}</div>
            </div>
          );
        })}
      </div>

      <section className="card fair-comparison-card">
        <div className="fair-comparison-header">
          <div>
            <h2>Fair Comparison</h2>
            <div className="muted">
              Compare provider rankings using the same evaluation set.
            </div>
          </div>
          <div
            className="dashboard-dataset-controls"
            role="group"
            aria-label="Model performance evaluation set"
          >
            {datasetOptions.map((option) => (
              <button
                className="dashboard-dataset-button"
                key={option.value}
                type="button"
                aria-pressed={performanceDataset === option.value}
                onClick={() => setPerformanceDataset(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="muted fair-comparison-note" role="status">
          {history.length === 0
            ? 'No saved evaluations yet.'
            : performanceIsFair
              ? fairHistory.length > 0
                ? `Using ${fairHistory.length} fair ${
                    fairHistory.length === 1 ? 'evaluation' : 'evaluations'
                  } with all four providers. Model cards below are ranked by average total score.`
                : 'No evaluations include all four providers yet.'
              : `Using all ${history.length} ${
                  history.length === 1 ? 'saved evaluation' : 'saved evaluations'
                }. Provider averages may not be directly comparable. Model cards below are ranked by average total score.`}
        </div>
      </section>

      <section className="dashboard-section">
        <h2>Model performance</h2>
        {performanceData.modelPerformance.length === 0 ? (
          <div className="card empty-card">
            {history.length === 0
              ? 'No model performance yet'
              : performanceIsFair
                ? 'No evaluations include all four providers yet'
                : 'No model performance yet'}
          </div>
        ) : (
          <div className="grid three">
            {rankedModels.map((model, index) => (
              <div className="card model-card" key={model.name}>
                <div className="top">
                  <strong>
                    <span className="performance-rank">#{index + 1}</span>{' '}
                    {model.name}
                  </strong>
                  <span className="big">{model.avg.toFixed(1)} / 40</span>
                </div>
                <div className="bar">
                  <i
                    style={{
                      width: `${(model.avg / 40) * 100}%`,
                      backgroundColor: model.color,
                    }}
                  ></i>
                </div>
                <div className="muted">
                  Average total score · {model.wins} wins
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid charts">
        <div className="card chart-card">
          <div className="score-trend-header">
            <div>
              <h2>Score trend</h2>
              <div className="muted">
                Gaps indicate evaluations where a provider did not participate.
              </div>
            </div>
            <div
              className="dashboard-dataset-controls"
              role="group"
              aria-label="Score trend evaluation set"
            >
              {datasetOptions.map((option) => (
                <button
                  className="dashboard-dataset-button"
                  key={option.value}
                  type="button"
                  aria-pressed={trendDataset === option.value}
                  onClick={() => setTrendDataset(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="muted score-trend-note" role="status">
            {history.length === 0
              ? 'No saved evaluations yet.'
              : trendIsFair
                ? fairHistory.length > 0
                  ? `Showing ${fairHistory.length} ${
                      fairHistory.length === 1 ? 'evaluation' : 'evaluations'
                    } with all four providers.`
                  : 'No evaluations include all four providers yet.'
                : `Showing all ${history.length} ${
                    history.length === 1 ? 'saved evaluation' : 'saved evaluations'
                  }.`}
          </div>
          {trendData.scoreTrend.length === 0 ? (
            <div className="empty-chart">
              {history.length > 0 && trendIsFair
                ? 'No evaluations include all four providers yet'
                : 'No score trend data yet'}
            </div>
          ) : (
            <div className="chart" aria-label="Line chart of evaluation scores over time">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData.scoreTrend}>
                  <CartesianGrid stroke="#252d52" strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke="#9fa8cc" />
                  <YAxis
                    domain={[0, 40]}
                    stroke="#9fa8cc"
                    label={{
                      value: 'Total score (out of 40)',
                      angle: -90,
                      position: 'insideLeft',
                      fill: '#9fa8cc',
                    }}
                  />
                  <Tooltip
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.label || ''
                    }
                    contentStyle={{
                      background: '#131934',
                      border: '1px solid #252d52',
                      borderRadius: '10px',
                      color: '#eef0fb',
                    }}
                  />
                  <Legend wrapperStyle={{ color: '#eef0fb' }} />
                  {trendData.modelPerformance.map((model) => (
                    <Line
                      key={model.name}
                      type="linear"
                      dataKey={model.name}
                      name={model.name}
                      stroke={model.color}
                      strokeWidth={2}
                      connectNulls={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="card chart-card">
          <h2>Win share</h2>
          {dashboard.winShare.length === 0 ? (
            <div className="empty-chart">No win share data yet</div>
          ) : (
            <div className="chart" aria-label="Pie chart of evaluation win percentages">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={dashboard.winShare}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="70%"
                    outerRadius="85%"
                    stroke="#131934"
                    strokeWidth={3}
                  >
                    {dashboard.winShare.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name, item) => [
                      `${value} (${item.payload.percent.toFixed(1)}%)`,
                      name,
                    ]}
                    contentStyle={{
                      background: '#131934',
                      border: '1px solid #252d52',
                      borderRadius: '10px',
                      color: '#eef0fb',
                    }}
                  />
                  <Legend
                    wrapperStyle={{ color: '#eef0fb' }}
                    formatter={(name, item) =>
                      `${name} (${item.payload.percent.toFixed(1)}%)`
                    }
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="card recent-card">
        <h2>Recent evaluations</h2>
        <div className="muted recent-subtitle">
          Verdict ranks first; total score out of 40 breaks ties
        </div>
        {dashboard.recentEvaluations.length === 0 ? (
          <div className="empty-table">No evaluations yet</div>
        ) : (
          <div className="scroll">
            <table className="recent-evaluations-table">
              <thead>
                <tr>
                  <th>Question</th>
                  {MODEL_PROVIDERS.map((provider) => (
                    <th key={provider}>
                      <span className="recent-provider-heading">
                        <i
                          className="recent-provider-dot"
                          style={{ backgroundColor: MODEL_COLORS[provider] }}
                        ></i>
                        {provider}
                      </span>
                    </th>
                  ))}
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.recentEvaluations.map((evaluation) => {
                  const scores = new Map(
                    evaluation.scores.map((score) => [
                      score.modelName,
                      score,
                    ])
                  );
                  const highestRanked = evaluation.scores.reduce(
                    (best, score) =>
                      compareEvaluationRank(score, best) > 0 ? score : best,
                    evaluation.scores[0]
                  );
                  const winners = evaluation.scores.filter(
                    (score) =>
                      compareEvaluationRank(score, highestRanked) === 0
                  );

                  return (
                    <tr key={evaluation.id}>
                      <td className="recent-question-cell">
                        <div className="recent-question">
                          {evaluation.question}
                        </div>
                        <div className="muted recent-evaluation-meta">
                          {evaluation.mode === 'consistency'
                            ? 'Consistency (average)'
                            : 'Normal'}
                          {' · '}
                          {formatEvaluationDate(evaluation.createdAt)}
                        </div>
                      </td>
                      {MODEL_PROVIDERS.map((provider) => {
                        const score = scores.get(provider);
                        const isWinner = winners.some(
                          (winner) => winner.modelName === provider
                        );

                        return (
                          <td key={provider} className="recent-score-cell">
                            {score === undefined ? (
                              <span className="muted">—</span>
                            ) : (
                              <span
                                className={
                                  isWinner
                                    ? 'recent-score recent-score-winner'
                                    : 'recent-score'
                                }
                              >
                                {score.totalScore.toFixed(1)}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="recent-result-cell">
                        {winners.length === 0
                          ? '—'
                          : winners.length > 1
                            ? `Tie (${winners.length})`
                            : (
                              <>
                                {winners[0].modelName}
                                <VerdictBadge verdict={winners[0].verdict} />
                              </>
                            )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default Dashboard;
