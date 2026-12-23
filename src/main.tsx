import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { detectLang, setLang } from './lib/i18n';

// Se carga primero el idioma elegido (o el del navegador) para que nunca se vea un instante en español antes de cambiar.
const boot = async () => {
  const lang = detectLang();
  if (lang !== 'es') await setLang(lang).catch(() => false);
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
};
void boot();
