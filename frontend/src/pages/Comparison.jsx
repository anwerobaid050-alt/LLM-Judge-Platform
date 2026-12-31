import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildComparisonData,
  readEvaluationHistory,
} from '../data/evaluationHistory.js';

function Comparison() {
  const [history] = useState(readEvaluationHistory);
  const comparison = buildComparisonData(history);

  return (
    <section className="comparison-page">
      <header className="comparison-header">
        <h1>Comparison</h1>
        <div className="muted">
          Compare models using saved evaluation history
        </div>
      </header>

      {comparison.evaluationCount === 0 ? (
        <div className="card comparison-empty">
          No evaluations yet. Complete an evaluation to compare model scores.
        </div>
      ) : (
        <>
          <section className="comparison-section">
            <div>
              <h2>Total score comparison</h2>
              <div className="muted">
                Average total score out of 40, based on each model&apos;s saved
                evaluations.
              </div>
            </div>
            <div className="grid three comparison-models">
              {comparison.models.map((model) => (
                <div className="card comparison-model-card" key={model.name}>
                  <div className="top">
                    <strong>{model.name}</strong>
                    <strong>{model.averageTotalScore.toFixed(1)} / 40</strong>
                  </div>
                  <div className="muted">
                    Based on {model.evaluationCount}{' '}
                    {model.evaluationCount === 1 ? 'evaluation' : 'evaluations'}
                  </div>
                </div>
              ))}
            </div>
            <div className="card comparison-chart-card">
              <div className="comparison-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparison.models}>
                    <CartesianGrid stroke="#252d52" strokeDasharray="3 3" />
                    <XAxis dataKey="name" stroke="#9fa8cc" />
                    <YAxis domain={[0, 40]} stroke="#9fa8cc" />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      formatter={(value) => [`${Number(value).toFixed(1)} / 40`, 'Average total score']}
                      contentStyle={{
                        background: '#131934',
                        border: '1px solid #252d52',
                        borderRadius: '10px',
                        color: '#eef0fb',
                      }}
                      labelStyle={{ color: '#eef0fb' }}
                      itemStyle={{ color: '#eef0fb' }}
                    />
                    <Bar
                      dataKey="averageTotalScore"
                      name="Average total score"
                      radius={[6, 6, 0, 0]}
                    >
                      {comparison.models.map((model) => (
                        <Cell key={model.name} fill={model.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          <section className="comparison-section">
            <div>
              <h2>Criteria comparison</h2>
              <div className="muted">
                Average score out of 10 for evaluations in which each model
                participated.
              </div>
            </div>
            <div className="card comparison-chart-card">
              <div className="comparison-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparison.criteriaScores}>
                    <CartesianGrid stroke="#252d52" strokeDasharray="3 3" />
                    <XAxis dataKey="criterion" stroke="#9fa8cc" />
                    <YAxis
                      domain={[0, 10]}
                      ticks={[0, 2, 4, 6, 8, 10]}
                      stroke="#9fa8cc"
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.05)' }}
                      formatter={(value) => [`${Number(value).toFixed(1)} / 10`, 'Average score']}
                      contentStyle={{
                        background: '#131934',
                        border: '1px solid #252d52',
                        borderRadius: '10px',
                        color: '#eef0fb',
                      }}
                      labelStyle={{ color: '#eef0fb' }}
                      itemStyle={{ color: '#eef0fb' }}
                    />
                    <Legend
                      wrapperStyle={{ color: '#eef0fb' }}
                      itemSorter={(item) =>
                        comparison.models.findIndex(
                          (model) => model.name === item.value
                        )
                      }
                    />
                    {comparison.models.map((model) => (
                      <Bar
                        key={model.chartKey}
                        dataKey={model.chartKey}
                        name={model.name}
                        fill={model.color}
                        radius={[5, 5, 0, 0]}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

        </>
      )}
    </section>
  );
}

export default Comparison;
