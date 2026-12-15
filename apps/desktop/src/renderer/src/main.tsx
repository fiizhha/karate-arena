import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadPrefs } from './lib/prefs';
import './styles.css';

const theme = loadPrefs().theme;
document.documentElement.dataset.theme = theme;
document.documentElement.style.colorScheme = theme;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
