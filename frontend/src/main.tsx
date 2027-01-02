import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  AiAssistantPage,
  AiSettingsPage,
  BuildingsPage,
  ComparePage,
  DashboardPage,
  ImportPage,
  InterventionsPage,
  MapPage,
  NotFoundPage,
  ResultPage,
  ScenarioPage,
  SensitivityPage
} from './lib/routes';
import { AppShell } from './components/shell/AppShell';
import { ToastProvider } from './components/ui/Toast';
import { LoadingBlock } from './components/ui/primitives';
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
          <Suspense fallback={<LoadingBlock label="Caricamento sezione" />}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/map" element={<MapPage />} />
              <Route path="/buildings" element={<BuildingsPage />} />
              <Route path="/interventions" element={<InterventionsPage />} />
              <Route path="/scenario" element={<ScenarioPage />} />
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
          </Suspense>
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
