import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Suppress benign Vite/WebSocket errors that occur in sandboxed environments
window.addEventListener('unhandledrejection', (event) => {
  const reasonStr = String(event.reason || '');
  const reasonMessage = String(event.reason?.message || '');
  if (
    reasonStr.includes('WebSocket closed without opened') ||
    reasonStr.toLowerCase().includes('websocket') ||
    reasonMessage.includes('WebSocket closed without opened') ||
    reasonMessage.toLowerCase().includes('websocket')
  ) {
    event.preventDefault();
    event.stopPropagation();
  }
});

window.addEventListener('error', (event) => {
  const msg = String(event.message || '');
  const errMessage = String(event.error?.message || '');
  if (
    msg.includes('WebSocket closed without opened') ||
    msg.toLowerCase().includes('websocket') ||
    errMessage.includes('WebSocket closed without opened') ||
    errMessage.toLowerCase().includes('websocket')
  ) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
