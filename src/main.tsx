import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
  let lastUpdateCheck = 0;
  let reloadingForUpdate = false;
  const hadController = Boolean(navigator.serviceWorker.controller);

  const isProtectedRoute = () =>
    /^\/(?:admin|checkout|cart|account|profile|login|signup)(?:\/|$)/i.test(window.location.pathname);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadingForUpdate) return;
    if (isProtectedRoute()) {
      window.dispatchEvent(new CustomEvent('haibahair:sw-update-ready'));
      return;
    }
    reloadingForUpdate = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
    const swOptions: RegistrationOptions = {
      scope: '/',
      updateViaCache: 'none',
      type: import.meta.env.DEV ? 'module' : 'classic',
    };
    navigator.serviceWorker
      .register(swUrl, swOptions)
      .then((registration) => {
        const checkForUpdate = () => {
          if (!navigator.onLine) return;
          const now = Date.now();
          if (now - lastUpdateCheck < UPDATE_CHECK_INTERVAL_MS) return;
          lastUpdateCheck = now;
          registration.update().catch(() => {
            // ignore offline update check failures
          });
        };
        checkForUpdate();
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdate();
          }
        });
      })
      .catch(() => {
        // ignore SW registration failure in restricted frames
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
