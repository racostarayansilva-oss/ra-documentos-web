import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(<StrictMode><App /></StrictMode>);

// Service worker: o app abre como app na Tela de Início do iPhone e carrega mais rápido
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).catch(() => {}); });
}
