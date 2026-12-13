import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { applyDocumentTheme, loadSavedTheme } from './lib/theme.ts';
import './index.css';

applyDocumentTheme(loadSavedTheme());

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
