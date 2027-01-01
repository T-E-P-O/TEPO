import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import MapPage from './pages/MapPage';
import BuildingsPage from './pages/BuildingsPage';
import InterventionsPage from './pages/InterventionsPage';
import ScenarioBuilder from './pages/ScenarioBuilder';
import ResultPage from './pages/ResultPage';
import ComparePage from './pages/ComparePage';
import ImportPage from './pages/ImportPage';
import SensitivityPage from './pages/SensitivityPage';
import AiSettingsPage from './pages/AiSettingsPage';
import AiAssistantPage from './pages/AiAssistantPage';
import NotFoundPage from './pages/NotFoundPage';
import { AppShell } from './components/shell/AppShell';
import { ToastProvider } from './components/ui/Toast';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components-structure.css';
import './styles/components-controls.css';
import './styles/components-data.css';
import './styles/components-feedback.css';
import './styles/components-content.css';
import './styles/components-responsive.css';
import './styles/charts.css';
import './styles/print.css';

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AppShell>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/buildings" element={<BuildingsPage />} />
            <Route path="/interventions" element={<InterventionsPage />} />
            <Route path="/scenario" element={<ScenarioBuilder />} />
            <Route path="/result" element={<ResultPage />} />
            <Route path="/compare" element={<ComparePage />} />
            <Route path="/sensitivity" element={<SensitivityPage />} />
            <Route path="/import" element={<ImportPage />} />
            <Route path="/assistente-ai" element={<AiAssistantPage />} />
            <Route path="/ai-assistant" element={<AiAssistantPage />} />
            <Route path="/ai-settings" element={<AiSettingsPage />} />
            <Route path="/mappa" element={<Navigate to="/map" replace />} />
            <Route path="/edifici" element={<Navigate to="/buildings" replace />} />
            <Route path="/interventi" element={<Navigate to="/interventions" replace />} />
            <Route path="/risultato" element={<Navigate to="/result" replace />} />
            <Route path="/confronto" element={<Navigate to="/compare" replace />} />
            <Route path="/sensibilita" element={<Navigate to="/sensitivity" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AppShell>
      </ToastProvider>
    </BrowserRouter>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
