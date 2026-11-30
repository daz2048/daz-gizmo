import 'katex/dist/katex.min.css';
import './styles/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { startI18n } from './i18n/start.ts';
import { registerServiceWorker } from './features/pwa/serviceWorker.ts';

registerServiceWorker();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
const container = root;

void startI18n().then(() => {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
