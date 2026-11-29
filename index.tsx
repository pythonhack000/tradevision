import { registerSW } from 'virtual:pwa-register';
import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { FullPageSkeleton } from './components/LoadingSkeleton';
import { logEnvValidation } from './utils/env';
import { installSfxUnlock } from './portfolio/sound/sfx';
import { applyAccent, readAccent } from './portfolio/accent';

installSfxUnlock();
applyAccent(readAccent());

// Validate and log environment configuration
logEnvValidation();

// PWA: a new deploy activates its service worker and reloads the page onto the fresh build.
if (import.meta.env.PROD) registerSW({ immediate: true });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<FullPageSkeleton />}>
        <App />
      </Suspense>
    </ErrorBoundary>
  </React.StrictMode>
);
