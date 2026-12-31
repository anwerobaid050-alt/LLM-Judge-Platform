import { useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Evaluate from './pages/Evaluate.jsx';
import Comparison from './pages/Comparison.jsx';
import History from './pages/History.jsx';
import { MODEL_PROVIDERS } from './data/providers.js';

function App() {
  const [activePage, setActivePage] = useState('Dashboard');
  const [evaluateState, setEvaluateState] = useState({
    question: '',
    answers: Object.fromEntries(
      MODEL_PROVIDERS.map((provider) => [provider, ''])
    ),
    evaluation: null,
    consistencyResult: null,
    consistencyMode: false,
    submittedAnswers: [],
    loading: false,
    error: '',
    storageWarning: '',
  });
  const evaluationInFlight = useRef(false);

  return (
    <div className="app-layout">
      <Sidebar activePage={activePage} setActivePage={setActivePage} />
      <main className="main-content">
        {activePage === 'Dashboard' ? <Dashboard /> : null}
        {activePage === 'Evaluate' ? (
          <Evaluate
            evaluateState={evaluateState}
            setEvaluateState={setEvaluateState}
            evaluationInFlight={evaluationInFlight}
          />
        ) : null}
        {activePage === 'Comparison' ? <Comparison /> : null}
        {activePage === 'History' ? <History /> : null}
        {activePage !== 'Dashboard' &&
        activePage !== 'Evaluate' &&
        activePage !== 'Comparison' &&
        activePage !== 'History' ? (
          <h1>{activePage}</h1>
        ) : null}
      </main>
    </div>
  );
}

export default App;
