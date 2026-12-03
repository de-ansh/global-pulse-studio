import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { api } from './api/client';
import './index.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  // Covers hosts that serve this page without the backend's login check (Vite, nginx).
  api
    .me()
    .then(({ email }) => {
      if (!email) {
        window.location.replace('/api/auth/login');
        return;
      }
      ReactDOM.createRoot(rootEl).render(
        <React.StrictMode>
          <App />
        </React.StrictMode>
      );
    })
    .catch(() => {
      rootEl.textContent = 'Could not reach the Global Pulse Studio server. Reload to try again.';
    });
}
